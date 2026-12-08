import unittest
from knowledge_rag import checked_documents, retrieve, _indexed_corpus
from rebrief_backend import ApiError

class ScaleTests(unittest.TestCase):
    def test_project_capacity_exact_spans_and_cache_invalidation(self):
        docs=[{'id':f'd{i}','projectId':'p','title':f'品牌规范 {i}','source':f'rule-{i}.md','kind':'guideline','text':('品牌层级与版面留白。\n'*700)[:10000],'example':False} for i in range(200)]
        docs[-1]['text']='专属测试词青苔绿须保持印刷一致。\n'+docs[-1]['text'][20:]
        checked=checked_documents(docs,'p')
        self.assertEqual(len(checked),200)
        _indexed_corpus.cache_clear()
        first=retrieve(checked,'专属测试词青苔绿')
        self.assertTrue(any(c['documentId']=='d199' for c in first['citations']))
        for c in first['citations']:
            original=next(d['text'] for d in checked if d['id']==c['documentId'])
            self.assertEqual(c['excerpt'],original[c['charStart']:c['charEnd']])
        retrieve(checked,'品牌留白')
        self.assertEqual(_indexed_corpus.cache_info().hits,1)
        checked[-1]['text']='更新原文：青苔绿需要另行复核。'
        retrieve(checked,'青苔绿')
        self.assertEqual(_indexed_corpus.cache_info().misses,2)
        with self.assertRaises(ApiError):checked_documents(docs+[dict(docs[0],id='extra')],'p')
