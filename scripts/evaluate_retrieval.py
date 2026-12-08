"""A small, disclosed fixture check; not a retrieval quality benchmark."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from knowledge_rag import retrieve

documents = [{'id': p.stem, 'projectId': 'evaluation', 'title': p.stem,
              'source': str(p.relative_to(ROOT)), 'text': p.read_text('utf-8'),
              'kind': 'guideline', 'example': True} for p in sorted((ROOT / 'examples').glob('*.md'))]
cases = [('品牌名称与产品信息的阅读层级', 'brand-hierarchy'),
         ('包装颜色太冷，希望温暖自然', 'warm-palette'),
         ('信息拥挤，如何留白和分组', 'layout-whitespace'),
         ('高级一点的反馈怎么澄清', 'clarification'),
         ('任务验收条件与版本记录', 'handoff')]
passed = 0
for query, expected in cases:
    result = retrieve(documents, query)
    found = expected in [c['documentId'] for c in result['citations']]
    passed += found
    print(json.dumps({'query': query, 'expected_in_top_5': expected, 'passed': found}, ensure_ascii=False))
unrelated = retrieve(documents, '量子纠缠测量')
assert unrelated['noEvidence'], 'Unrelated query should not invent evidence'
print(f'{passed}/{len(cases)} disclosed example queries matched expected source; unrelated query abstained.')
raise SystemExit(0 if passed == len(cases) else 1)
