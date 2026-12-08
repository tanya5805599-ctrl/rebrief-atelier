import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeed,validateState} from '../public/studio.js';
import {revisionFingerprint,commitRevision} from '../public/revision-core.js';
import {safeRecord,appendAudit,startAgentRun,recordAgentEvent,finishAgentRun,recoverInterruptedRuns,linkRevisionVersion,linkActiveRevision,validHistoryState,recordTaskTransition,roundChain,runMarkdown,savedMessages,formatRecordTime} from '../public/project-history.js';

function fixture(){
 const state=createSeed(),p=state.projects[0];p.revisionDraft={text:'品牌名称再突出一点。',source:'客户评审',versionId:'version-1',method:'bm25',lastRunId:'r1'};
 const r={id:'r1',projectId:p.id,feedback:p.revisionDraft.text,source:'客户评审',versionId:'version-1',createdAt:'2026-12-08T06:00:00Z',fingerprint:revisionFingerprint(state,p,p.revisionDraft),status:'ready',retrieval:{method:'bm25',documents:0,chunks:0,citations:[],noEvidence:true},analysis:{summary:'人工确认阅读顺序。',questions:[],items:[{id:'i1',quote:'品牌名称再突出一点',target:'品牌名称',title:'调整品牌位置',reason:'依据已确认的目标',acceptance:'人工检查阅读顺序',priority:'normal',sourceIds:[]}]},answers:[],events:[]};
 state.revisionRuns=[r];let n=0;const next=commitRevision(state,r.id,r.fingerprint,['i1'],{uid:prefix=>prefix+'-fixture-'+(++n),date:()=> '2026-12-08'}).state;
 next.versions.push({...structuredClone(next.versions[0]),id:'version-result',name:'02 / Result'});return {state:next,p:next.projects[0],run:next.revisionRuns[0]};
}
test('tool results persist actual IDs and redact keys, headers, connection objects and binary data',()=>{
 const state=createSeed(),key='synthetic-private-key',r=startAgentRun(state,state.projects[0],'agent','制定修改任务',{model:'test-chat'},[key]);
 recordAgentEvent(r,{type:'tool_success',name:'create_design_tasks',args:{query:key},result:{created:[{id:'task-actual',title:'调整层级'}],apiKey:key,connection:{apiKey:'another-key'},headers:{Authorization:'Bearer '+key},image:'data:image/png;base64,AAAA'}},[key]);
 const all=JSON.stringify(r);assert.ok(all.includes('task-actual'));assert.equal(all.includes(key),false);assert.equal(all.includes('another-key'),false);assert.equal(all.includes('data:image'),false);assert.equal(all.includes('Authorization'),false);assert.equal(validateState(state),true);
});
test('safe tool checkpoints remain resumable and completed calls are retained',()=>{
 const key='synthetic-key',messages=[{role:'user',content:'比较方案 '+key},{role:'assistant',content:null,tool_calls:[{id:'call-1',type:'function',function:{name:'get_project_context',arguments:'{}'}}]},{role:'tool',tool_call_id:'call-1',content:'{"status":"saved","taskId":"task-actual"}'}];
 const saved=savedMessages(messages,[key]);assert.equal(saved.resumable,true);assert.ok(JSON.stringify(saved).includes('task-actual'));assert.equal(JSON.stringify(saved).includes(key),false);
 assert.equal(savedMessages(Array.from({length:61},()=>({role:'user',content:'a'}))).resumable,false);
});
test('reloading in-progress records marks interruption without rerunning anything',()=>{
 const state=createSeed();state.revisionRuns=[{id:'pending',projectId:state.activeProject,status:'running',events:[]}];const agent=startAgentRun(state,state.projects[0],'agent','创建任务');Object.assign(agent,savedMessages([{role:'user',content:'创建任务'}]));
 assert.equal(recoverInterruptedRuns(state),true);assert.equal(agent.status,'interrupted');assert.equal(agent.resumable,true);assert.equal(state.revisionRuns[0].status,'interrupted');assert.equal(recoverInterruptedRuns(state),false);
});
test('result links retain baseline version and are idempotent with bidirectional associations',()=>{
 const {state,run}=fixture();assert.equal(linkRevisionVersion(state,run.id,'version-result'),true);assert.equal(run.versionId,'version-1');assert.equal(state.tasks[0].versionId,'version-1');assert.deepEqual(state.tasks[0].resultVersionIds,['version-result']);assert.deepEqual(state.versions[1].revisionRunIds,[run.id]);const count=run.events.length;assert.equal(linkRevisionVersion(state,run.id,'version-result'),false);assert.equal(run.events.length,count);assert.equal(validateState(state),true);
});
test('cross-project, original-version and unconfirmed links are rejected',()=>{
 const {state,run}=fixture();state.versions.push({...state.versions[1],id:'foreign',projectId:'other'});assert.throws(()=>linkRevisionVersion(state,run.id,'foreign'));assert.throws(()=>linkRevisionVersion(state,run.id,run.versionId));run.status='ready';assert.throws(()=>linkRevisionVersion(state,run.id,'version-result'));
});
test('versions only auto-link after explicit activation of a confirmed plan',()=>{
 const {state,p,run}=fixture();assert.equal(linkActiveRevision(state,state.versions[1]),false);p.activeRevisionRunId=run.id;assert.equal(linkActiveRevision(state,state.versions[1]),true);assert.equal(validateState(state),true);
});
test('parent rounds stay ordered; cycles and foreign parents cannot enter backups',()=>{
 const {state,run}=fixture();const child=structuredClone(run);child.id='r2';child.parentRunId=run.id;state.revisionRuns.push(child);assert.deepEqual(roundChain(state,child).map(r=>r.id),['r1','r2']);assert.equal(validateState(state),true);run.parentRunId='r2';assert.equal(validateState(state),false);delete run.parentRunId;child.parentRunId='unknown';assert.equal(validateState(state),false);
});
test('manual task completion records human confirmation without inventing visual verification',()=>{
 const {state,run}=fixture(),task=state.tasks[0];const before=run.events.length;task.status='done';recordTaskTransition(state,task,'todo');assert.equal(run.events.length,before+1);assert.ok(run.events.at(-1).summary.includes('未执行自动视觉验收'));assert.ok(run.events.at(-1).output.includes('done'));assert.equal(validateState(state),true);
});
test('failed run retains completed tool results and export includes sources and versions',()=>{
 const {state,p,run}=fixture();p.activeRevisionRunId=run.id;linkRevisionVersion(state,run.id,'version-result');const a=startAgentRun(state,p,'agent','整理任务');recordAgentEvent(a,{type:'tool_success',name:'create_design_tasks',result:{created:[{id:'actual-task'}]}});finishAgentRun(a,'failed',[{role:'user',content:'整理任务'}],'模型暂不可用');assert.equal(a.status,'failed');assert.ok(a.events[1].output.includes('actual-task'));assert.equal(validateState(state),true);const report=runMarkdown(state,run);assert.ok(report.includes('原版本：01 / Essential'));assert.ok(report.includes('成果版本：02 / Result'));assert.ok(report.includes('create_revision_tasks'));
});
test('bad event fields, foreign agent references and inconsistent links are rejected',()=>{
 const {state,p,run}=fixture();const a=startAgentRun(state,p,'agent','比较方案');a.events[0].apiKey='bad';assert.equal(validateState(state),false);delete a.events[0].apiKey;state.versions[1].agentRunIds=['unknown'];assert.equal(validHistoryState(state),false);delete state.versions[1].agentRunIds;linkRevisionVersion(state,run.id,'version-result');state.versions[1].revisionRunIds=[];assert.equal(validateState(state),false);
});
test('input and output clipping are explicit and dates display in Shanghai time',()=>{
 const r={events:[]};appendAudit(r,{type:'tool',name:'test',input:'x'.repeat(2500),output:'y'.repeat(7000)});assert.equal(r.events[0].input.length,2000);assert.equal(r.events[0].inputTruncated,true);assert.equal(r.events[0].truncated,true);assert.ok(formatRecordTime('2026-12-08T06:00:00Z').includes('14:00:00'));
});
