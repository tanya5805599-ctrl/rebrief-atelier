"""Project-scoped text RAG: exact source spans, BM25 baseline, optional local BGE.

No automatic model downloads. No paths supplied by browser requests are opened.
User documents are supplied per request and remain in the browser's workspace.
"""
from collections import Counter
from functools import lru_cache
from bisect import bisect_left
import json
import hashlib
import importlib.util
import math
import os
from pathlib import Path
import re
import threading

from rebrief_backend import ApiError, invalid, string

MAX_DOCUMENTS = 200
MAX_TOTAL = 2000000
_model_lock = threading.Lock()
_local_model = None
_local_model_path = None


def embedding_status():
    path = os.environ.get('REBRIEF_EMBEDDING_MODEL', '').strip()
    available = bool(path and Path(path).is_dir() and importlib.util.find_spec('sentence_transformers'))
    return {'available': available, 'model': '本地中文 Embedding' if available else None,
            'message': '已配置本地模型，首次检索时加载。' if available else '向量检索需安装可选依赖并配置本地模型；文字检索可直接使用。'}


def checked_documents(value, project_id):
    if not isinstance(value, list) or len(value) > MAX_DOCUMENTS:
        invalid('每个项目最多提交 200 份设计资料。')
    result, seen, total = [], set(), 0
    for doc in value:
        if not isinstance(doc, dict) or doc.get('projectId') != project_id:
            invalid('设计资料必须属于当前项目。')
        clean = {'id': string(doc.get('id'), 128, '资料编号', 1), 'projectId': project_id,
                 'title': string(doc.get('title'), 160, '资料标题', 1),
                 'source': string(doc.get('source'), 300, '资料来源', 1),
                 'text': string(doc.get('text'), 64000, '资料正文', 1),
                 'kind': doc.get('kind', 'guideline'), 'example': doc.get('example') is True}
        if clean['id'] == '__current_brief__' or clean['id'] in seen or clean['kind'] not in ('brief', 'guideline', 'case', 'feedback') or not clean['text'].strip():
            invalid('资料编号重复，或资料类型 / 正文不正确。')
        seen.add(clean['id'])
        total += len(clean['text'])
        result.append(clean)
    if total > MAX_TOTAL:
        invalid('当前项目资料总量超过 200 万字，请分项目整理。')
    return result


def split_documents(documents):
    chunks = []
    for doc in documents:
        text, start = doc['text'], 0
        newlines=[i for i,c in enumerate(text) if c=='\n']
        digest=hashlib.sha256(json.dumps(doc,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
        while start < len(text):
            end = min(len(text), start + 700)
            if end < len(text):
                boundary = text.rfind('\n', start + 400, end)
                if boundary >= 0:
                    end = boundary + 1
            excerpt = text[start:end]
            leading = len(excerpt) - len(excerpt.lstrip())
            trailing = len(excerpt.rstrip())
            a, b = start + leading, start + trailing
            if a < b:
                fingerprint = hashlib.sha256((digest + ':' + str(a)).encode()).hexdigest()[:16]
                chunks.append({'id': 'src-' + fingerprint, 'documentId': doc['id'], 'title': doc['title'],
                               'source': doc['source'], 'kind': doc['kind'], 'example': doc.get('example', False),
                               'lineStart': bisect_left(newlines,a) + 1,
                               'lineEnd': bisect_left(newlines,b-1) + 1,
                               'charStart': a, 'charEnd': b, 'excerpt': text[a:b]})
            if end == len(text):
                break
            start = max(start + 1, end - 80)
    return chunks


def tokens(text):
    result = []
    for part in re.findall(r'[\u3400-\u9fff]+|[a-z0-9][a-z0-9_-]*', text.casefold()):
        if '\u3400' <= part[0] <= '\u9fff':
            result.extend(part[i:i + 2] for i in range(len(part) - 1))
            if len(part) == 1 and part not in '的了和是在我你它这那把再更些一点':
                result.append(part)
        else:
            result.append(part)
    return result


def _score_query(query, documents, average, frequencies):
    query_terms = set(tokens(query))
    scores = []
    for d in documents:
        length, score = sum(d.values()), 0.0
        for term in query_terms.intersection(d):
            inverse = math.log(1 + (len(documents) - frequencies[term] + 0.5) / (frequencies[term] + 0.5))
            score += inverse * d[term] * 2.2 / (d[term] + 1.2 * (0.25 + 0.75 * length / average))
        scores.append(score)
    return scores


def bm25_scores(query, chunks):
    documents = [Counter(tokens(c['title'] + '\n' + c['excerpt'])) for c in chunks]
    average = sum(sum(d.values()) for d in documents) / max(1, len(documents)) or 1
    return _score_query(query, documents, average, Counter(term for d in documents for term in d))


@lru_cache(maxsize=2)
def _indexed_corpus(serialized):
    chunks=split_documents(json.loads(serialized))
    counters=[Counter(tokens(c['title'] + '\n' + c['excerpt'])) for c in chunks]
    average=sum(sum(d.values()) for d in counters)/max(1,len(counters)) or 1
    frequencies=Counter(term for d in counters for term in d)
    return chunks,counters,average,frequencies


def dense_scores(query, chunks):
    global _local_model, _local_model_path
    if not embedding_status()['available']:
        raise ApiError(503, 'embedding_not_configured', '本地 Embedding 尚未配置。可先选择文字检索，或按 README 安装本地模型。')
    path = str(Path(os.environ['REBRIEF_EMBEDDING_MODEL']).resolve())
    try:
        with _model_lock:
            from sentence_transformers import SentenceTransformer
            if _local_model is None or _local_model_path != path:
                _local_model = SentenceTransformer(path, device='cpu', local_files_only=True, trust_remote_code=False)
                _local_model_path = path
            vectors = _local_model.encode([c['title'] + '\n' + c['excerpt'] for c in chunks], normalize_embeddings=True)
            query_vector = _local_model.encode(['为这个句子生成表示以用于检索相关文章：' + query], normalize_embeddings=True)[0]
            return [float(sum(float(x) * float(y) for x, y in zip(row, query_vector))) for row in vectors]
    except Exception:
        raise ApiError(503, 'embedding_unavailable', '本地 Embedding 加载或编码失败，请检查模型目录与可选依赖；未自动切换检索方式。') from None


def retrieve(documents, query, method='bm25', embedder=None):
    string(query, 10000, '检索问题', 1)
    if method not in ('bm25', 'local-bge'):
        invalid('请选择受支持的检索方式。')
    serialized=json.dumps(documents,ensure_ascii=False,sort_keys=True,separators=(',',':'))
    chunks,counters,average,frequencies=_indexed_corpus(serialized)
    if not chunks:
        return {'method': method, 'documents': len(documents), 'chunks': 0, 'citations': [], 'noEvidence': True}
    scores = _score_query(query,counters,average,frequencies) if method == 'bm25' else (embedder or dense_scores)(query, chunks)
    if len(scores) != len(chunks) or any(not math.isfinite(s) for s in scores):
        raise ApiError(502, 'invalid_embedding_response', '检索分数无效。')
    threshold = 0 if method == 'bm25' else 0.50
    ranked = sorted(zip(scores, chunks), key=lambda row: (-row[0], row[1]['id']))
    chosen, per_document = [], Counter()
    for score, chunk in ranked:
        if score <= threshold or per_document[chunk['documentId']] >= 2:
            continue
        chosen.append({**chunk, 'score': round(score, 5)})
        per_document[chunk['documentId']] += 1
        if len(chosen) == 5:
            break
    return {'method': method, 'documents': len(documents), 'chunks': len(chunks), 'citations': chosen, 'noEvidence': not chosen}
