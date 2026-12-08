/** Persist observable inputs, outputs and effects; never private model reasoning. */
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,n,min=0)=>typeof v==='string'&&v.length>=min&&v.length<=n;
const id=prefix=>prefix+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
export const timestamp=()=>new Date().toISOString();
export const formatRecordTime=value=>{const d=new Date(value);return Number.isNaN(d.valueOf())?String(value||''):d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});};
const EVENT_STATES=['running','succeeded','failed','cancelled','interrupted','skipped'];
const EVENT_TYPES=['request','tool','model','task','version','state'];
const RUN_STATES=['running','succeeded','failed','cancelled','interrupted','reset'];
const MODES=['chat','design','voice','agent'];
const sensitive=/api.?key|authorization|secret|password|credential|connection|headers|baseurl|b64_json|modelscene/i;

export function safeRecord(value,secrets=[]){
 function clean(v,depth){
  if(depth>7)return '[内容层级已截断]';
  if(typeof v==='string'){
   for(const secret of secrets)if(typeof secret==='string'&&secret)v=v.split(secret).join('[redacted]');
   return v.replace(/\bsk-[A-Za-z0-9_-]{8,}/g,'[redacted]').replace(/Bearer\s+[^\s"<>]+/gi,'Bearer [redacted]').replace(/data:(?:image\/[a-z+.-]+|model\/gltf-binary|application\/octet-stream);base64,[A-Za-z0-9+/=]+/gi,'[二进制数据保留在关联版本]');
  }
  if(Array.isArray(v))return v.slice(0,60).map(x=>clean(x,depth+1));
  if(record(v)){const out={};for(const [key,entry]of Object.entries(v).slice(0,60)){if(['__proto__','constructor','prototype'].includes(key)||sensitive.test(key)||/^(?:token|access_token|refresh_token|image|imageUrl|image_url)$/i.test(key))continue;out[key]=clean(entry,depth+1);}return out;}
  return typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'||v===null?v:null;
 }
 return clean(value,0);
}
function encoded(value,max,secrets){if(value===undefined)return '';const clean=safeRecord(value,secrets),s=typeof clean==='string'?clean:JSON.stringify(clean);return s.slice(0,max);}
export function auditEvent(input,secrets=[]){
 const event={id:id('event'),type:EVENT_TYPES.includes(input.type)?input.type:'state',name:encoded(input.name||'操作',100,secrets),status:EVENT_STATES.includes(input.status)?input.status:'succeeded',at:timestamp(),summary:encoded(input.summary||'',500,secrets),input:encoded(input.input,2000,secrets),output:encoded(input.output,6000,secrets)};
 event.truncated=(typeof input.output==='string'?input.output.length:JSON.stringify(safeRecord(input.output,secrets)||'').length)>6000;
 event.inputTruncated=(typeof input.input==='string'?input.input.length:JSON.stringify(safeRecord(input.input,secrets)||'').length)>2000;
 return event;
}
export function appendAudit(run,input,secrets=[]){run.events||=[];run.events.push(auditEvent(input,secrets));if(run.events.length>60){run.events=run.events.slice(-60);run.eventsTruncated=true;}return run.events.at(-1);}
export function validAuditEvent(e){return record(e)&&Object.keys(e).every(k=>['id','type','name','status','at','summary','input','output','truncated','inputTruncated'].includes(k))&&text(e.id,128,1)&&EVENT_TYPES.includes(e.type)&&text(e.name,100,1)&&EVENT_STATES.includes(e.status)&&text(e.at,100,1)&&text(e.summary,500)&&text(e.input,2000)&&text(e.output,6000)&&typeof e.truncated==='boolean'&&(e.inputTruncated===undefined||typeof e.inputTruncated==='boolean');}
export function validAuditList(events){return events===undefined||Array.isArray(events)&&events.length<=60&&events.every(validAuditEvent);}

export function savedMessages(messages,secrets=[]){
 if(!Array.isArray(messages)||messages.length>60)return {messages:[],resumable:false};
 const out=safeRecord(messages,secrets);
 if(!validMessages(out))return {messages:[],resumable:false};
 return {messages:out,resumable:true};
}
function validMessages(messages){
 if(!Array.isArray(messages)||messages.length>60)return false;let total=0;
 for(const m of messages){if(!record(m)||!['user','assistant','tool'].includes(m.role)||!(m.content===null&&m.role==='assistant')&&!text(m.content,m.role==='tool'?30000:20000))return false;total+=(m.content||'').length;if(m.role==='tool'&&!text(m.tool_call_id,128,1))return false;if(m.tool_calls!==undefined&&(!Array.isArray(m.tool_calls)||m.tool_calls.length>4||!m.tool_calls.every(c=>record(c)&&text(c.id,128,1)&&c.type==='function'&&record(c.function)&&['get_project_context','search_references','create_design_tasks','generate_design_image'].includes(c.function.name)&&text(c.function.arguments,12000))))return false;}
 return total<=100000;
}
export function startAgentRun(state,p,mode,prompt,metadata={},secrets=[]){
 state.agentRuns||=[];if(state.agentRuns.length>=40)throw Error('已保存 40 轮 Agent 对话，请导出归档后整理。');
 const active=(state.revisionRuns||[]).find(r=>r.id===p.activeRevisionRunId&&r.projectId===p.id&&r.status==='committed');
 const run={id:id('agent-run'),projectId:p.id,mode,status:'running',createdAt:timestamp(),completedAt:'',prompt:encoded(prompt,8000,secrets),reply:'',model:encoded(metadata.model||'',160,secrets),revisionRunId:active?.id||'',versionId:active?.versionId||'',events:[],messages:[],resumable:false};
 appendAudit(run,{type:'request',name:'用户请求',status:'succeeded',input:run.prompt,summary:'开始本轮对话'},secrets);state.agentRuns.push(run);return run;
}
export function recordAgentEvent(run,event,secrets=[]){
 const type=event.type==='tool_start'||event.type==='tool_success'||event.type==='tool_error'?'tool':event.type==='model_start'||event.type==='model_complete'?'model':'state';
 const status=event.type==='model_start'||event.type==='tool_start'?'running':event.type==='tool_error'||event.type==='error'?'failed':event.result?.status==='skipped'?'skipped':'succeeded';
 return appendAudit(run,{type,name:event.name||(type==='model'?'对话模型':'执行状态'),status,input:event.args,output:event.result??event.text,summary:event.summary||(status==='running'?'请求已发起':status==='failed'?'执行未完成':'已返回实际结果')},secrets);
}
export function finishAgentRun(run,status,messages,reply,secrets=[]){
 Object.assign(run,{status,completedAt:timestamp(),reply:encoded(reply,10000,secrets)},savedMessages(messages,secrets));
 if(status==='reset')appendAudit(run,{type:'state',name:'开始新对话',status:'succeeded',summary:'已清空当前模式上下文；历史档案保留。'});
 else if(status!=='succeeded')appendAudit(run,{type:'state',name:'本轮结束',status,summary:status==='cancelled'?'用户停止了本轮操作':'本轮未完成，已保留实际完成的工具结果'},secrets);
}
export function recoverInterruptedRuns(state){
 let changed=false;
 for(const run of [...(state.revisionRuns||[]),...(state.agentRuns||[])])if(run.status==='running'){
  run.status='interrupted';run.completedAt=timestamp();appendAudit(run,{type:'state',name:'恢复工作空间',status:'interrupted',summary:'上次执行未记录完成；未自动重发请求。'});changed=true;
 }
 return changed;
}
export function activeRevision(state,projectId){const p=state.projects.find(p=>p.id===projectId);return(state.revisionRuns||[]).find(r=>r.id===p?.activeRevisionRunId&&r.projectId===projectId&&r.status==='committed')||null;}
export function linkRevisionVersion(state,runId,versionId){
 const run=(state.revisionRuns||[]).find(r=>r.id===runId),version=state.versions.find(v=>v.id===versionId);
 if(!run||run.status!=='committed'||!version||version.projectId!==run.projectId||run.versionId===versionId)throw Error('请选择同一项目中不同于原版本的成果版本。');
 if(run.resultVersionIds?.includes(versionId))return false;
 if((run.resultVersionIds||[]).length>=20)throw Error('本轮已关联 20 个成果版本，请新建下一轮反馈。');
 run.resultVersionIds||=[];run.resultVersionIds.push(versionId);version.revisionRunIds||=[];version.revisionRunIds.push(run.id);
 for(const task of state.tasks.filter(t=>t.revisionRunId===run.id)){task.resultVersionIds||=[];if(!task.resultVersionIds.includes(versionId))task.resultVersionIds.push(versionId);}
 appendAudit(run,{type:'version',name:'关联成果版本',status:'succeeded',output:{versionId:version.id,name:version.name,taskIds:run.taskIds||[]},summary:'原版本保留；新版本已记录为本轮成果，尚未自动验收。'});return true;
}
export function linkActiveRevision(state,version){const run=activeRevision(state,version.projectId);return run?linkRevisionVersion(state,run.id,version.id):false;}
export function recordTaskTransition(state,task,previous){
 const run=(state.revisionRuns||[]).find(r=>r.id===task.revisionRunId&&r.projectId===task.projectId);if(!run||previous===task.status)return;
 appendAudit(run,{type:'task',name:'人工更新任务状态',status:'succeeded',input:{taskId:task.id,from:previous},output:{status:task.status,title:task.title},summary:task.status==='done'?'设计师确认完成；未执行自动视觉验收。':'设计师调整了任务状态。'});
}
export function validHistoryState(state){
 const runs=state.revisionRuns||[],agents=state.agentRuns||[],projects=new Set(state.projects.map(p=>p.id));
 if(!Array.isArray(agents)||agents.length>40||agents.some(r=>!record(r))||new Set(agents.map(r=>r.id)).size!==agents.length)return false;
 const ownVersion=(id,pid)=>!id||state.versions.some(v=>v.id===id&&v.projectId===pid);
 for(const r of runs){
  if(!validAuditList(r.events)||r.parentRunId&&!runs.some(p=>p.id===r.parentRunId&&p.projectId===r.projectId&&p.id!==r.id))return false;
  const seen=new Set([r.id]);let parent=r;while(parent.parentRunId){if(seen.has(parent.parentRunId))return false;seen.add(parent.parentRunId);parent=runs.find(p=>p.id===parent.parentRunId);if(!parent)return false;}
  if(r.resultVersionIds&&(!Array.isArray(r.resultVersionIds)||r.resultVersionIds.length>20||new Set(r.resultVersionIds).size!==r.resultVersionIds.length||r.resultVersionIds.some(id=>!ownVersion(id,r.projectId)||id===r.versionId||!state.versions.find(v=>v.id===id)?.revisionRunIds?.includes(r.id))))return false;
 }
 for(const r of agents)if(!text(r.id,128,1)||!projects.has(r.projectId)||!MODES.includes(r.mode)||!RUN_STATES.includes(r.status)||!text(r.createdAt,100,1)||!text(r.completedAt,100)||!text(r.prompt,8000)||!text(r.reply,10000)||!text(r.model,160)||!text(r.revisionRunId,128)||r.revisionRunId&&!runs.some(x=>x.id===r.revisionRunId&&x.projectId===r.projectId)||!ownVersion(r.versionId,r.projectId)||!validAuditList(r.events)||!validMessages(r.messages)||typeof r.resumable!=='boolean')return false;
 for(const p of state.projects)if(p.activeRevisionRunId&&!runs.some(r=>r.id===p.activeRevisionRunId&&r.projectId===p.id&&r.status==='committed'))return false;
 for(const v of state.versions)if(v.revisionRunIds&&(!Array.isArray(v.revisionRunIds)||v.revisionRunIds.length>60||new Set(v.revisionRunIds).size!==v.revisionRunIds.length||v.revisionRunIds.some(id=>!runs.some(r=>r.id===id&&r.projectId===v.projectId&&r.resultVersionIds?.includes(v.id)))))return false;
 for(const v of state.versions)if(v.agentRunIds&&(!Array.isArray(v.agentRunIds)||v.agentRunIds.length>40||v.agentRunIds.some(id=>!agents.some(r=>r.id===id&&r.projectId===v.projectId))))return false;
 for(const task of state.tasks)if(task.agentRunId&&!agents.some(r=>r.id===task.agentRunId&&r.projectId===task.projectId))return false;
 for(const task of state.tasks)if(task.resultVersionIds&&(!Array.isArray(task.resultVersionIds)||task.resultVersionIds.length>20||task.resultVersionIds.some(id=>!ownVersion(id,task.projectId))))return false;
 return true;
}
export function roundChain(state,run){const chain=[];let r=run;const seen=new Set();while(r&&!seen.has(r.id)){seen.add(r.id);chain.unshift(r);r=(state.revisionRuns||[]).find(p=>p.id===r.parentRunId&&p.projectId===run.projectId);}return chain;}
export function runMarkdown(state,run,kind='revision'){
 const p=state.projects.find(p=>p.id===run.projectId),versions=[run.versionId,...(run.resultVersionIds||[])].filter(Boolean).map(id=>state.versions.find(v=>v.id===id)).filter(Boolean);
 const blocks=[`# ${kind==='revision'?'反馈迭代':'Agent 执行'}复盘`,`项目：${p?.name||run.projectId}\n\n记录：${run.id}\n\n状态：${run.status}\n\n时间：${run.createdAt}`,`## 原始输入\n\n${run.feedback||run.prompt}`];
 if(run.analysis)blocks.push('## 修改计划\n\n'+run.analysis.summary+'\n\n'+run.analysis.items.map(t=>`- ${t.title}\n  - 原话：${t.quote}\n  - 验收：${t.acceptance}`).join('\n'));
 if(run.answers?.length)blocks.push('## 澄清回答\n\n'+run.answers.map(a=>`- ${a.question}\n  - ${a.answer}`).join('\n'));
 if(run.retrieval?.citations.length)blocks.push('## 检索原文与出处\n\n'+run.retrieval.citations.map(c=>`### ${c.title}\n\n${c.source} · L${c.lineStart}–${c.lineEnd}\n\n${c.excerpt}`).join('\n\n'));
 blocks.push('## 实际执行记录\n\n'+(run.events||[]).map(e=>`### ${e.name} · ${e.status}\n\n${e.at}\n\n${e.summary}\n\n输入：\n${e.input||'—'}\n\n输出${e.truncated?'（已截断）':''}：\n${e.output||'—'}`).join('\n\n'));
 blocks.push('## 关联版本\n\n'+(versions.map(v=>`- ${v.id===run.versionId?'原版本':'成果版本'}：${v.name}（${v.id}）`).join('\n')||'尚未关联成果版本。'));
 if(run.reply)blocks.push('## 模型回复\n\n'+run.reply);return blocks.join('\n\n');
}
