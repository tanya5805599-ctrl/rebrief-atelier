import copy
import json
import os
from pathlib import Path
import threading
import unittest
from unittest.mock import patch
import http.client

from knowledge_rag import checked_documents, retrieve, split_documents
from rebrief_backend import ApiError, Cancellation, reply
from revision_api import revision_api
from server import LocalServer

PROJECT = {'id': 'p-aether', 'name': 'AETHER', 'brief': '温暖、克制的自然护理包装，品牌先于产品信息被识别。', 'audience': '25–35 岁都市人群', 'keywords': '自然、温暖'}
FEEDBACK = '品牌名称再突出一点。包装颜色太冷，希望温暖自然一些。'
KEY = 'test-revision-key-not-real'
ROOT = Path(__file__).resolve().parents[1]
DOCS = [{'id': p.stem, 'projectId': PROJECT['id'], 'title': p.stem, 'source': str(p.relative_to(ROOT)), 'text': p.read_text(), 'kind': 'guideline', 'example': True} for p in sorted((ROOT / 'examples').glob('*.md'))]


def base(action='analyze'):
    return {'action': action, 'feedback': FEEDBACK, 'project': copy.deepcopy(PROJECT), 'documents': copy.deepcopy(DOCS), 'method': 'bm25', 'connection': {'baseUrl': 'https://api.openai-proxy.org/v1', 'apiKey': KEY, 'model': 'test-chat'}}


def response_for(kwargs, questions=True):
    incoming = json.loads(kwargs['body'])
    data = json.loads(incoming['messages'][1]['content'])
    sources = data['retrieved_evidence']
    output = {'summary': '先确认品牌突出对应的阅读目标。',
              'questions': [{'quote': '品牌名称再突出一点', 'question': '希望优先调整品牌名称的字号、位置还是留白？', 'reason': '避免将突出直接等同于放大。'}] if questions else [],
              'items': [{'quote': '品牌名称再突出一点', 'target': '品牌名称', 'title': '比较品牌与产品名称的阅读层级', 'reason': '围绕已确认的阅读顺序形成两个方向。', 'acceptance': '由设计师在同一展示尺度确认阅读顺序。', 'priority': 'high', 'sourceIds': [sources[0]['id']] if sources else []}]}
    return {'model': 'test-chat', 'choices': [{'message': {'role': 'assistant', 'content': json.dumps(output, ensure_ascii=False)}}]}


class RetrievalTests(unittest.TestCase):
    def test_excerpt_and_line_numbers_are_exact_for_long_sources(self):
        text = '\n'.join(f'第{i}段：品牌名称与说明信息需要分级。' for i in range(90))
        docs = [{'id': 'doc', 'projectId': 'p', 'title': '版面规范', 'source': '规范.md', 'kind': 'guideline', 'text': text, 'example': False}]
        chunks = split_documents(docs)
        self.assertGreater(len(chunks), 2)
        for c in chunks:
            self.assertEqual(c['excerpt'], text[c['charStart']:c['charEnd']])
            self.assertEqual(c['lineStart'], text.count('\n', 0, c['charStart']) + 1)
            self.assertEqual(c['lineEnd'], text.count('\n', 0, c['charEnd'] - 1) + 1)
            self.assertLessEqual(len(c['excerpt']), 700)

    def test_chinese_retrieval_finds_relevant_source(self):
        result = retrieve(DOCS, '包装颜色太冷，希望温暖自然一些')
        self.assertFalse(result['noEvidence'])
        self.assertIn('warm-palette', [c['documentId'] for c in result['citations']])
        self.assertTrue(all(c['example'] for c in result['citations']))

    def test_unrelated_query_returns_no_evidence(self):
        result = retrieve(DOCS, '量子纠缠测量')
        self.assertEqual(result['citations'], [])
        self.assertTrue(result['noEvidence'])

    def test_cross_project_duplicate_and_reserved_sources_rejected(self):
        for docs in [[{**DOCS[0], 'projectId': 'other'}], [DOCS[0], DOCS[0]], [{**DOCS[0], 'id': '__current_brief__'}]]:
            with self.subTest(docs=docs[0]['id']), self.assertRaises(ApiError):
                checked_documents(docs, PROJECT['id'])

    def test_document_size_and_count_limits(self):
        for docs in [[{**DOCS[0], 'text': 'x' * 64001}], [dict(DOCS[0], id=str(i)) for i in range(201)], [{**DOCS[0], 'text': '   '}]]:
            with self.assertRaises(ApiError):
                checked_documents(docs, PROJECT['id'])

    def test_requested_dense_mode_does_not_silently_fall_back(self):
        with patch.dict(os.environ, {'REBRIEF_EMBEDDING_MODEL': ''}):
            with self.assertRaises(ApiError) as caught:
                retrieve(DOCS, FEEDBACK, 'local-bge')
        self.assertEqual(caught.exception.code, 'embedding_not_configured')

    def test_dense_ranking_contract_and_low_score_abstention(self):
        chunks = split_documents(DOCS)
        result = retrieve(DOCS, FEEDBACK, 'local-bge', lambda q, c: [0.8 if x['documentId'] == 'warm-palette' else 0.1 for x in c])
        self.assertEqual(result['method'], 'local-bge')
        self.assertTrue(all(c['documentId'] == 'warm-palette' for c in result['citations']))
        self.assertTrue(retrieve(DOCS, FEEDBACK, 'local-bge', lambda q, c: [0.1] * len(c))['noEvidence'])
        with self.assertRaises(ApiError):
            retrieve(DOCS, FEEDBACK, 'local-bge', lambda q, c: [float('nan')] * len(c))

    def test_source_change_invalidates_chunk_identifier(self):
        before = split_documents([DOCS[0]])[0]
        after = split_documents([{**DOCS[0], 'text': DOCS[0]['text'] + '\n新增规范'}])[0]
        self.assertNotEqual(before['id'], after['id'])


class RevisionTests(unittest.TestCase):
    def test_previous_round_context_is_bounded_and_available_to_model(self):
        payload = base()
        previous = {'id': 'previous-1', 'feedback': '先调整品牌层级', 'summary': '保留字号，调整位置和留白', 'tasks': [{'title': '比较品牌位置', 'acceptance': '人工核对阅读顺序', 'status': 'done'}]}
        payload['previousRound'] = previous
        def fetcher(url, **kwargs):
            supplied = json.loads(json.loads(kwargs['body'])['messages'][1]['content'])
            self.assertEqual(supplied['previous_round_context'], previous)
            return reply(response_for(kwargs, False))
        result = json.loads(revision_api(payload, fetcher).data)
        self.assertEqual(result['execution'][-1]['input']['previousRoundId'], 'previous-1')
        payload['previousRound']['summary'] = 'x' * 2001
        with self.assertRaises(ApiError):
            revision_api(payload, fetcher)

    def test_provider_failure_retains_the_completed_retrieval_result(self):
        with self.assertRaises(ApiError) as caught:
            revision_api(base(), lambda *a, **k: reply({'error': {'message': KEY}}, 401))
        error = caught.exception
        self.assertEqual(error.status, 401)
        self.assertTrue(error.details['retrieval']['citations'])
        self.assertEqual(error.details['execution'][0]['name'], 'retrieve_design_knowledge')
        self.assertEqual(error.details['execution'][0]['status'], 'succeeded')
        self.assertNotIn(KEY, json.dumps(error.details))

    def test_invalid_model_output_preserves_retrieval_without_claiming_analysis_success(self):
        with self.assertRaises(ApiError) as caught:
            revision_api(base(), lambda *a, **k: reply({'choices': [{'message': {'content': 'not json'}}]}))
        self.assertEqual([e['name'] for e in caught.exception.details['execution']], ['retrieve_design_knowledge'])

    def test_retrieve_action_requires_no_model_credentials_or_call(self):
        payload = base('retrieve')
        payload.pop('connection')
        r = revision_api(payload, lambda *a, **k: self.fail('unexpected paid call'))
        self.assertEqual(r.status, 200)
        self.assertTrue(json.loads(r.data)['retrieval']['citations'])

    def test_analysis_injects_actual_retrieval_into_model_and_proposes_questions(self):
        def fetcher(url, **kwargs):
            self.assertEqual(url, 'https://api.openai-proxy.org/v1/chat/completions')
            self.assertEqual(kwargs['headers']['Authorization'], 'Bearer ' + KEY)
            body = json.loads(kwargs['body'])
            self.assertNotIn(KEY, json.dumps(body))
            supplied = json.loads(body['messages'][1]['content'])
            self.assertEqual(supplied['project']['brief'], PROJECT['brief'])
            self.assertTrue(supplied['retrieved_evidence'][0]['lineStart'])
            self.assertNotIn('tools', body)
            return reply(response_for(kwargs))
        result = json.loads(revision_api(base(), fetcher).data)
        self.assertEqual(result['status'], 'awaiting_clarification')
        ids = {c['id'] for c in result['retrieval']['citations']}
        self.assertTrue(set(result['analysis']['items'][0]['sourceIds']).issubset(ids))
        self.assertNotIn(KEY, json.dumps(result))

    def test_answered_clarification_is_forwarded_before_ready_plan(self):
        payload = base()
        payload['answers'] = [{'question': '希望调整什么？', 'quote': '品牌名称再突出一点', 'answer': '先保留字号，通过位置与留白改善阅读顺序。'}]
        def fetcher(url, **kwargs):
            supplied = json.loads(json.loads(kwargs['body'])['messages'][1]['content'])
            self.assertEqual(supplied['answers'], payload['answers'])
            return reply(response_for(kwargs, False))
        result = json.loads(revision_api(payload, fetcher).data)
        self.assertEqual(result['status'], 'ready')
        self.assertEqual(result['answers'], payload['answers'])

    def test_fabricated_quotes_citations_and_invalid_fields_are_rejected(self):
        for mutation in [lambda x: x['items'][0].update(quote='这句原话不存在'), lambda x: x['items'][0].update(sourceIds=['fabricated']), lambda x: x['questions'][0].update(quote='虚构反馈'), lambda x: x['items'][0].update(priority='urgent')]:
            def fetcher(url, **kwargs):
                response = response_for(kwargs)
                raw = json.loads(response['choices'][0]['message']['content'])
                mutation(raw)
                response['choices'][0]['message']['content'] = json.dumps(raw)
                return reply(response)
            with self.assertRaises(ApiError) as caught:
                revision_api(base(), fetcher)
            self.assertEqual(caught.exception.code, 'invalid_revision_response')

    def test_empty_retrieval_remains_explicit(self):
        payload = base()
        payload.update(documents=[], feedback='量子纠缠测量')
        payload['project']['brief'] = ''
        def fetcher(url, **kwargs):
            self.assertEqual(json.loads(json.loads(kwargs['body'])['messages'][1]['content'])['retrieved_evidence'], [])
            return reply({'choices': [{'message': {'content': json.dumps({'summary': '现有资料不足，请补充。', 'questions': [], 'items': [{'quote': '量子纠缠测量', 'target': '任务范围', 'title': '确认任务范围', 'reason': '缺乏设计项目资料', 'acceptance': '获得可核对的项目 Brief', 'priority': 'normal', 'sourceIds': []}]})}}]})
        result = json.loads(revision_api(payload, fetcher).data)
        self.assertTrue(result['retrieval']['noEvidence'])
        self.assertEqual(result['analysis']['items'][0]['sourceIds'], [])

    def test_invalid_model_json_or_credential_echo_never_becomes_saved_plan(self):
        with self.assertRaises(ApiError):
            revision_api(base(), lambda *a, **k: reply({'choices': [{'message': {'content': '这里不是JSON'}}]}))
        def echo(url, **kwargs):
            response = response_for(kwargs)
            raw = json.loads(response['choices'][0]['message']['content'])
            raw['summary'] = KEY
            response['choices'][0]['message']['content'] = json.dumps(raw)
            return reply(response)
        with self.assertRaises(ApiError) as caught:
            revision_api(base(), echo)
        self.assertNotIn(KEY, str(caught.exception))

    def test_cancelled_analysis_does_not_call_provider(self):
        cancel = Cancellation()
        cancel.cancel()
        with self.assertRaises(ApiError) as caught:
            revision_api(base(), lambda *a, **k: self.fail('must not call'), cancel)
        self.assertEqual(caught.exception.status, 499)

    def test_real_http_routes_accept_retrieve_and_enforce_same_origin(self):
        server = LocalServer(0, fetcher=lambda url, **kwargs: reply(response_for(kwargs)))
        thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': 0.01}, daemon=True)
        thread.start()
        try:
            origin = f'http://127.0.0.1:{server.server_port}'
            for value, expected in [(origin, 200), ('https://evil.com', 403)]:
                conn = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=3)
                conn.request('POST', '/api/revisions', json.dumps(base('retrieve')), {'Origin': value, 'Content-Type': 'application/json'})
                response = conn.getresponse()
                self.assertEqual(response.status, expected)
                response.read()
                conn.close()
            conn = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=3)
            conn.request('GET', '/api/knowledge/status')
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertIn('available', json.loads(response.read()))
            conn.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(2)


if __name__ == '__main__':
    unittest.main()
