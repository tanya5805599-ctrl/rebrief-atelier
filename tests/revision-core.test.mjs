import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeed,validateState} from '../public/studio.js';
import {sampleKnowledge,revisionFingerprint,commitRevision,validRun} from '../public/revision-core.js';

function fixture(){
 const state=createSeed(),p=state.projects[0];p.revisionDraft={text:'品牌名称再突出一点。',source:'客户评审',versionId:'version-1',method:'bm25',lastRunId:'revision-1'};
 const doc=state.knowledge[0],cite={id:'src-1',documentId:doc.id,title:doc.title,source:doc.source,excerpt:doc.text,lineStart:1,lineEnd:6,charStart:0,charEnd:doc.text.length,kind:doc.kind,example:true,score:1};
 const run={id:'revision-1',projectId:p.id,feedback:p.revisionDraft.text,source:'客户评审',versionId:'version-1',createdAt:'2026-12-08T06:00:00Z',fingerprint:revisionFingerprint(state,p,p.revisionDraft),status:'ready',retrieval:{method:'bm25',documents:7,chunks:7,citations:[cite],noEvidence:false},analysis:{summary:'按确认的阅读顺序调整。',questions:[],items:[{id:'item-1',quote:'品牌名称再突出一点',target:'品牌名称',title:'比较品牌名称的留白',reason:'依据 Brief 的阅读目标',acceptance:'人工对照同一展示尺度检查',priority:'high',sourceIds:['src-1']}]},answers:[],draftAnswers:{}};
 state.revisionRuns=[run];return {state,p,run};
}
let sequence=0;const helpers={uid:prefix=>prefix+'-new-'+(++sequence),date:()=> '2026-12-08'};
const commit=({state,run})=>commitRevision(state,run.id,run.fingerprint,['item-1'],helpers);

test('legacy backup without revision data remains valid; samples have explicit provenance',()=>{
 const old=createSeed();delete old.knowledge;delete old.revisionRuns;assert.equal(validateState(old),true);
 const state=createSeed();assert.equal(state.knowledge.length,7);assert.ok(state.knowledge.every(d=>d.example&&d.text.includes('教学')||d.text.includes('课堂')));assert.equal(validateState(state),true);
});
test('confirmed plan writes tasks with original quote, source snapshot, criteria and project links',()=>{
 const f=fixture();assert.equal(validateState(f.state),true);const result=commit(f);const task=result.state.tasks[0];
 assert.equal(task.projectId,f.p.id);assert.equal(task.quote,f.run.analysis.items[0].quote);assert.equal(task.evidence[0].excerpt,f.state.knowledge[0].text);assert.equal(task.status,'todo');assert.ok(task.acceptance);assert.equal(result.state.revisionRuns[0].status,'committed');assert.equal(validateState(result.state),true);assert.equal(f.state.revisionRuns[0].status,'ready');
});
test('questions block task writes even if caller attempts direct confirmation',()=>{
 const f=fixture();f.run.status='awaiting_clarification';f.run.analysis.questions=[{id:'q-1',quote:'品牌名称再突出一点',question:'优先改什么？',reason:'仍有歧义'}];assert.equal(validateState(f.state),true);assert.throws(()=>commit(f),/先回答澄清/);assert.equal(f.state.feedback.length,1);
});
test('committed run cannot be written twice',()=>{
 const f=fixture(),first=commit(f);assert.throws(()=>commitRevision(first.state,f.run.id,f.run.fingerprint,['item-1'],helpers),/无需重复/);
});
test('changed feedback, Brief, source text, retrieval method or version makes plan stale',()=>{
 for(const mutate of [f=>f.p.revisionDraft.text+='再暖一些',f=>f.p.brief+='必须保留字号',f=>f.state.knowledge[0].text+='更新',f=>f.p.revisionDraft.method='local-bge',f=>f.state.versions[0].note+='更新']){const f=fixture();mutate(f);assert.throws(()=>commit(f),/已改变/);}
});
test('project scope and unknown task selections are rejected',()=>{
 const f=fixture();f.state.activeProject='other';assert.throws(()=>commit(f),/发起反馈分析的项目/);
 const g=fixture();assert.throws(()=>commitRevision(g.state,g.run.id,g.run.fingerprint,['not-found'],helpers),/有效的修改任务/);
});
test('malformed, fabricated and empty fields cannot be imported or committed',()=>{
 for(const mutate of [f=>f.run.analysis.items[0].sourceIds=['invented'],f=>f.run.analysis.items[0].quote='不在反馈里',f=>f.run.analysis.items[0].title='',f=>f.run.retrieval.citations[0].excerpt='x'.repeat(701)]){const f=fixture();mutate(f);assert.equal(validateState(f.state),false);assert.throws(()=>commit(f));}
 for(const key of ['knowledge','revisionRuns']){const state=createSeed();state[key]=[null];assert.equal(validateState(state),false);}
});
test('historical source excerpt survives source removal and full backup roundtrip',()=>{
 const f=fixture(),result=commit(f);result.state.knowledge=[];const restored=JSON.parse(JSON.stringify(result.state));assert.equal(validateState(restored),true);assert.ok(restored.tasks[0].evidence[0].excerpt.includes('课堂'));
});
test('invalid cross-project documents, version links and run records are rejected',()=>{
 const f=fixture();f.state.knowledge[0].projectId='other';assert.equal(validateState(f.state),false);
 const g=fixture();g.run.versionId='unknown';assert.equal(validRun(g.run,new Set([g.p.id]),g.state.versions),false);
 const h=fixture();h.run.status='ready';h.run.analysis.questions=[{id:'q-1',quote:'品牌名称再突出一点',question:'待确认',reason:'仍有歧义'}];assert.equal(validateState(h.state),false);
});
