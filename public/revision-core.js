import {validHistoryState,appendAudit,validAuditList} from './project-history.js';
import {KNOWLEDGE_SAMPLES} from './knowledge-samples.js';

const text=(v,n,min=0)=>typeof v==='string'&&v.length>=min&&v.length<=n;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const number=v=>Number.isInteger(v)&&v>=0;
export const sampleKnowledge=projectId=>KNOWLEDGE_SAMPLES.map(d=>({...d,id:d.id+'-'+projectId,projectId}));
export const projectKnowledge=(state,projectId)=>(state.knowledge||[]).filter(d=>d.projectId===projectId);
export const citationsFor=(run,item)=>run.retrieval.citations.filter(c=>item.sourceIds.includes(c.id));

function validCitation(c){return record(c)&&text(c.id,128,1)&&text(c.documentId,128,1)&&text(c.title,160,1)&&text(c.source,300,1)&&text(c.excerpt,700,1)&&number(c.lineStart)&&c.lineStart>=1&&number(c.lineEnd)&&c.lineEnd>=c.lineStart&&number(c.charStart)&&number(c.charEnd)&&c.charEnd>c.charStart&&typeof c.example==='boolean'&&Number.isFinite(c.score);}
export function validRetrieval(r){return record(r)&&['bm25','local-bge'].includes(r.method)&&number(r.documents)&&r.documents<=201&&number(r.chunks)&&r.chunks<=10000&&typeof r.noEvidence==='boolean'&&Array.isArray(r.citations)&&r.citations.length<=5&&r.citations.every(validCitation)&&new Set(r.citations.map(c=>c.id)).size===r.citations.length&&r.noEvidence===(r.citations.length===0);}
function validAnswer(a,feedback){return record(a)&&text(a.question,600,1)&&text(a.quote,2000,1)&&feedback.includes(a.quote)&&text(a.answer,1200,1);}
export function validAnalysis(a,feedback,retrieval){
 if(!record(a)||!text(a.summary,2000,1)||!Array.isArray(a.questions)||a.questions.length>6||!Array.isArray(a.items)||!a.items.length||a.items.length>8)return false;
 const sources=new Set(retrieval.citations.map(c=>c.id));
 return new Set(a.questions.map(q=>q.id)).size===a.questions.length&&new Set(a.items.map(t=>t.id)).size===a.items.length&&a.questions.every(q=>record(q)&&text(q.id,128,1)&&text(q.question,600,1)&&text(q.quote,2000,1)&&feedback.includes(q.quote)&&text(q.reason,1000,1))&&a.items.every(t=>record(t)&&text(t.id,128,1)&&text(t.quote,2000,1)&&feedback.includes(t.quote)&&text(t.target,180,1)&&text(t.title,180,1)&&text(t.reason,1600,1)&&text(t.acceptance,1200,1)&&['normal','high'].includes(t.priority)&&Array.isArray(t.sourceIds)&&t.sourceIds.length<=5&&t.sourceIds.every(id=>sources.has(id)));
}
export function validRun(run,projects,versions){
 if(!record(run)||!text(run.id,128,1)||!projects.has(run.projectId)||!text(run.feedback,6000,1)||!text(run.source,120)||!text(run.versionId,128)||run.versionId&&!versions.some(v=>v.id===run.versionId&&v.projectId===run.projectId)||!text(run.createdAt,100,1)||!text(run.fingerprint,32,1)||!['running','failed','cancelled','interrupted','retrieved','awaiting_clarification','ready','committed'].includes(run.status))return false;
 if(!Array.isArray(run.answers)||run.answers.length>18||!run.answers.every(a=>validAnswer(a,run.feedback))||!validAuditList(run.events))return false;
 const unfinished=['running','failed','cancelled','interrupted'].includes(run.status);
 if(unfinished){if(run.analysis||run.retrieval&&!validRetrieval(run.retrieval))return false;}
 else if(!validRetrieval(run.retrieval)||!(run.status==='retrieved'?!run.analysis:validAnalysis(run.analysis,run.feedback,run.retrieval)))return false;
 if(['ready','committed'].includes(run.status)&&run.analysis.questions.length)return false;
 if(run.proposedAnalysis&&!validAnalysis(run.proposedAnalysis,run.feedback,run.retrieval))return false;
 if(run.draftAnswers&&(!record(run.draftAnswers)||Object.keys(run.draftAnswers).length>6||!Object.values(run.draftAnswers).every(a=>text(a,1200))))return false;
 if(run.taskIds&&(!Array.isArray(run.taskIds)||run.taskIds.length>8||!run.taskIds.every(id=>text(id,128,1))))return false;
 if(run.parentRunId!==undefined&&!text(run.parentRunId,128))return false;
 if(run.inputSnapshot&&(!record(run.inputSnapshot)||!text(run.inputSnapshot.name,160)||!text(run.inputSnapshot.brief,6000)||!text(run.inputSnapshot.audience,1000)||!text(run.inputSnapshot.keywords,1000)))return false;
 if(run.versionSnapshot&&(!record(run.versionSnapshot)||!text(run.versionSnapshot.id,128)||!text(run.versionSnapshot.name,200)||!text(run.versionSnapshot.note,3000)))return false;
 return true;
}
export function validateRevisionData(state){
 const ps=new Set(state.projects.map(p=>p.id)),docs=state.knowledge||[],runs=state.revisionRuns||[];
 if(!Array.isArray(docs)||docs.length>1000||!Array.isArray(runs)||runs.length>60||docs.some(d=>!record(d))||runs.some(r=>!record(r))||new Set(docs.map(d=>d.id)).size!==docs.length||new Set(runs.map(r=>r.id)).size!==runs.length)return false;
 for(const d of docs)if(!record(d)||!ps.has(d.projectId)||!text(d.id,128,1)||!text(d.title,160,1)||!text(d.source,300,1)||!text(d.text,64000,1)||!d.text.trim()||!['brief','guideline','case','feedback'].includes(d.kind)||typeof d.example!=='boolean')return false;
 if(docs.reduce((n,d)=>n+d.text.length,0)>4000000)return false;
 for(const pid of ps){const own=docs.filter(d=>d.projectId===pid);if(own.length>200||own.reduce((n,d)=>n+d.text.length,0)>2000000)return false;}
 for(const run of runs)if(!validRun(run,ps,state.versions))return false;
 for(const p of state.projects)if(p.revisionDraft){const d=p.revisionDraft;if(!record(d)||!text(d.text,6000)||!text(d.source,120)||!text(d.versionId,128)||!text(d.lastRunId,128)||!['bm25','local-bge'].includes(d.method)||d.lastRunId&&!runs.some(r=>r.id===d.lastRunId&&r.projectId===p.id))return false;}
 if(!validHistoryState(state))return false;
 for(const p of state.projects)if(p.revisionDraft){const d=p.revisionDraft;if(d.parentRunId&&!runs.some(r=>r.id===d.parentRunId&&r.projectId===p.id))return false;if(d.carryAnswers&&(!Array.isArray(d.carryAnswers)||d.carryAnswers.length>18||!d.carryAnswers.every(a=>record(a)&&text(a.question,600,1)&&text(a.quote,2000,1)&&text(a.answer,1200,1))))return false;}
 for(const task of state.tasks){if(task.revisionRunId&&!runs.some(r=>r.id===task.revisionRunId&&r.projectId===task.projectId))return false;if(task.evidence&&(!Array.isArray(task.evidence)||task.evidence.length>5||!task.evidence.every(validCitation)))return false;for(const [key,limit]of[['acceptance',1200],['target',180],['reason',1600]])if(task[key]!==undefined&&!text(task[key],limit))return false;}
 return true;
}

export function revisionFingerprint(state,p,draft){
 const version=state.versions.find(v=>v.id===draft.versionId&&v.projectId===p.id);
 const input=JSON.stringify({project:[p.id,p.name,p.brief,p.audience,p.keywords,p.stage],draft:[draft.text,draft.source,draft.versionId,draft.method],version:version?[version.id,version.name,version.note]:null,documents:projectKnowledge(state,p.id).map(d=>[d.id,d.title,d.source,d.kind,d.text,d.example]).sort((a,b)=>a[0].localeCompare(b[0]))});
 let hash=2166136261;for(let i=0;i<input.length;i++)hash=Math.imul(hash^input.charCodeAt(i),16777619);return(hash>>>0).toString(16).padStart(8,'0');
}

export function commitRevision(state,runId,fingerprint,selectedIds,{uid,date}){
 const run=(state.revisionRuns||[]).find(r=>r.id===runId);
 if(!run||run.projectId!==state.activeProject)throw Error('请在发起反馈分析的项目中确认。');
 if(run.status==='committed')throw Error('这轮计划已经加入任务，无需重复提交。');
 if(!validRun(run,new Set(state.projects.map(p=>p.id)),state.versions))throw Error('修改计划或来源记录无效，请重新分析。');
 const p=state.projects.find(p=>p.id===run.projectId);
 if(!p?.revisionDraft||run.fingerprint!==fingerprint||fingerprint!==revisionFingerprint(state,p,p.revisionDraft))throw Error('反馈、版本或资料已改变，请重新分析后确认。');
 if(run.status!=='ready'||run.analysis.questions.length)throw Error('请先回答澄清问题，并重新整理修改计划。');
 if(!validAnalysis(run.analysis,run.feedback,run.retrieval))throw Error('任务或引用已改变，请检查标题、验收条件与来源。');
 if(!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.length>8||new Set(selectedIds).size!==selectedIds.length||selectedIds.some(id=>!run.analysis.items.some(t=>t.id===id)))throw Error('请选择有效的修改任务。');
 if(state.tasks.length+selectedIds.length>1000||state.feedback.length>=500)throw Error('项目容量已满，请先导出整理。');
 const next=structuredClone(state),r=next.revisionRuns.find(r=>r.id===runId),feedbackId=uid('feedback');
 const created=r.analysis.items.filter(t=>selectedIds.includes(t.id)).map(t=>({id:uid('revision-task'),projectId:r.projectId,title:t.title,target:t.target,reason:t.reason,quote:t.quote,acceptance:t.acceptance,evidence:citationsFor(r,t),revisionRunId:r.id,feedbackId,source:r.source||'客户反馈',versionId:r.versionId,status:'todo',priority:t.priority,stage:p.stage,category:'反馈改稿'}));
 next.feedback.unshift({id:feedbackId,projectId:r.projectId,text:r.feedback,source:r.source||'客户反馈',versionId:r.versionId,createdAt:date(),revisionRunId:r.id});
 next.tasks.unshift(...created);r.status='committed';r.taskIds=created.map(t=>t.id);r.committedAt=date();appendAudit(r,{type:'tool',name:'create_revision_tasks',status:'succeeded',input:{selectedItemIds:selectedIds},output:{feedbackId,created:created.map(t=>({id:t.id,title:t.title,status:t.status}))},summary:'设计师确认后，实际写入反馈与修改任务。'});
 return {state:next,taskIds:r.taskIds};
}
