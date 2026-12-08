import {BRAND_CASES} from './brand-cases.js';
import {appendAudit,timestamp,safeRecord,formatRecordTime} from './project-history.js';
import {escapeHtml as e,safeUrl,uid} from './studio.js';
import {sampleKnowledge,projectKnowledge,revisionFingerprint,commitRevision,validRun,validRetrieval,citationsFor} from './revision-core.js';

const sample='品牌名称再突出一点。包装颜色太冷，希望温暖自然一些。信息有点挤，需要更清晰的主次。';
const kinds={brief:'项目 Brief',guideline:'设计规范',case:'参考案例',feedback:'评审记录'};
const statuses={retrieved:'已检索',awaiting_clarification:'待澄清',ready:'待确认',committed:'已加入任务',running:'执行中',failed:'执行失败',cancelled:'已取消',interrupted:'上次中断'};
const methodName=m=>m==='local-bge'?'本地 Embedding':'本地文字检索 · BM25';
const b=(label,action,cls='btn',attrs='')=>`<button class="${cls}" data-revision="${action}" ${attrs}>${label}</button>`;
const now=()=>new Date().toISOString();

export function createRevision(host){
 const {getState,project,persist,render,toast,modal,closeModal,navigate,icon}=host;
 let knowledgeQuery='',knowledgeResult=null,knowledgeBusy=false,controller=null,running=false,currentAction='',embedding={available:false,message:'文字检索无需额外 API；向量检索可选。'},statusChecked=false,saveTimer,editor={id:'',title:'',source:'',kind:'guideline',text:''};
 const itemEdits=new Map();
 function ensure(){const state=getState();state.knowledge||=[];state.revisionRuns||=[];const p=project();p.revisionDraft||={text:'',source:'',versionId:'',lastRunId:'',method:'bm25'};return p.revisionDraft;}
 const docs=()=>projectKnowledge(getState(),project().id);
 const ownVersions=()=>getState().versions.filter(v=>v.projectId===project().id);
 function run(){const d=ensure(),r=getState().revisionRuns.find(r=>r.id===d.lastRunId&&r.projectId===project().id);return r&&r.fingerprint===revisionFingerprint(getState(),project(),d)?r:null;}
 function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist(),450);}
 function invalidate(){const d=ensure();if(d.lastRunId)d.parentRunId=d.lastRunId;d.lastRunId='';controller?.abort();scheduleSave();const target=document.getElementById('revision-output');if(target)target.innerHTML=output();}
 function sourceLabel(source){
  const url=safeUrl(source);
  return url?`<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(source)}</a>`:e(source);
 }
 function caseDocuments(){
  const sources=new Set(docs().map(d=>d.source));
  return BRAND_CASES.filter(item=>!sources.has(item.url)).map(item=>({
   id:uid('case-source'),projectId:project().id,kind:'case',example:false,
   title:`${item.brand} · ${item.title}`.slice(0,160),source:item.url,
   text:[`项目：${item.brand} / ${item.year} / ${item.author}`,`发布方英文原文摘录：“${item.sourceQuote}”`,
    `项目使用 AI 的环节（中文整理）：${item.aiUse}`,`设计观察（Rebrief 编辑）：${item.note}`].join('\n')
  }));
 }
 async function addDocuments(candidates,successMessage){
  if(!candidates.length){toast('这些资料已经在当前项目中');return;}
  const current=docs(),all=getState().knowledge;
  const textSize=items=>items.reduce((sum,item)=>sum+item.text.length,0);
  const extra=textSize(candidates);
  if(current.length+candidates.length>200||all.length+candidates.length>1000||textSize(current)+extra>2000000||textSize(all)+extra>4000000){
   throw Error('资料容量不足，请先整理当前项目。');
  }
  all.push(...candidates);
  invalidate();
  const saved=await persist();render();if(saved)toast(successMessage);
 }
 function retrievalMarkup(r){
  const retrieval=r?.retrieval;if(!retrieval)return '<div class="revision-empty"><span class="eyebrow">EVIDENCE FIRST</span><p>检索项目资料后，这里会显示相关原文、资料标题和行号。</p></div>';
  return `<div class="revision-evidence-heading"><h3>本轮依据 <span>${retrieval.citations.length}</span></h3><small>${e(methodName(retrieval.method))} · ${retrieval.documents} 份 / ${retrieval.chunks} 片段</small></div>${retrieval.noEvidence?'<p class="revision-no-evidence">未找到相关片段。建议补充规范或调整描述；本轮不能据此声称已有资料支持。</p>':retrieval.citations.map((c,i)=>`<article class="revision-citation"><div><span class="revision-cite-index">${String(i+1).padStart(2,'0')}</span><strong>${e(c.title)}</strong>${c.example?'<span class="badge">教学示例</span>':''}</div><blockquote>${e(c.excerpt)}</blockquote><footer><span>${sourceLabel(c.source)} · L${c.lineStart}${c.lineEnd!==c.lineStart?'–'+c.lineEnd:''}</span>${b('查看原文','source','text-btn',`data-cite="${e(c.id)}" data-run="${e(r.id)}"`)}</footer></article>`).join('')}`;
 }
 function itemValue(r,item,key){return itemEdits.get(r.id)?.[item.id]?.[key]??item[key];}
 function output(){
  const r=run();
  if(!r)return `<div class="revision-empty"><span class="revision-empty-symbol">${icon('chat')}</span><h3>先理解反馈，再决定怎么改。</h3><p>原话、当前 Brief 与设计资料会共同进入分析。先处理歧义，再确认可执行任务。</p></div>`;
  if(['running','failed','cancelled','interrupted'].includes(r.status))return `<div class="revision-summary"><span class="eyebrow">RUN RECORD</span><h3>${e(statuses[r.status])}</h3><p>${r.status==='running'?'正在等待服务端返回实际结果。':'这轮没有形成可确认的任务。原始反馈和已返回的执行结果已保留。'}</p>${r.status==='running'?'':b('重试这一轮','retry','btn',`data-run="${e(r.id)}"`)}${b('查看执行档案','open-history','text-btn',`data-run="${e(r.id)}"`)}</div>${retrievalMarkup(r)}`;
  if(r.status==='retrieved')return `<div class="revision-result-note"><strong>资料检索完成</strong><p>尚未调用语言模型。点击“检索并分析反馈”，继续整理澄清问题与任务。</p></div>${retrievalMarkup(r)}`;
  const a=r.analysis,answered=a.questions.every(q=>r.draftAnswers?.[q.id]?.trim());
  return `<div class="revision-summary"><span class="eyebrow">${r.status==='committed'?'RECORDED':'REVISION PLAN'}</span><h3>${e(statuses[r.status])}</h3><p>${e(a.summary)}</p><small>仅基于文字与检索资料，未自动检查版本图像。</small></div>${r.answers.length?`<details class="revision-answers"><summary>已确认的澄清回答 · ${r.answers.length}</summary>${r.answers.map(x=>`<div><strong>${e(x.question)}</strong><p>${e(x.answer)}</p></div>`).join('')}</details>`:''}${a.questions.length?`<section class="revision-clarifications"><div class="section-heading"><h3>先说清楚这 ${a.questions.length} 件事</h3><span class="badge clarify">任务暂不入库</span></div>${a.questions.map((q,i)=>`<div class="revision-question"><label for="rev-answer-${e(q.id)}"><span>${String(i+1).padStart(2,'0')}</span>${e(q.question)}</label><q>${e(q.quote)}</q><p>${e(q.reason)}</p><textarea id="rev-answer-${e(q.id)}" data-revision-answer="${e(q.id)}" rows="2" maxlength="1200" placeholder="填写你的判断或与客户确认的结果…" ${running?'disabled':''}>${e(r.draftAnswers?.[q.id]||'')}</textarea></div>`).join('')}${b('提交回答，更新修改计划','clarify','btn primary full',running||!answered?'disabled':'')}<p class="revision-fineprint">回答会随原反馈再次提交给对话模型。</p></section>`:''}<section class="revision-plan"><div class="section-heading"><h3>${a.questions.length?'暂定任务':'可确认的修改任务'}</h3><span class="muted small">${a.items.length} 项</span></div>${a.items.map((t,i)=>`<article class="revision-plan-card"><div class="revision-task-top"><label><input type="checkbox" data-revision-select="${e(t.id)}" checked ${r.status==='committed'?'disabled':''}><span>${String(i+1).padStart(2,'0')} / ${e(t.target)}</span></label><span class="badge">${t.priority==='high'?'优先处理':'常规'}</span></div><q>${e(t.quote)}</q><input data-revision-item="${e(t.id)}" data-revision-field="title" value="${e(itemValue(r,t,'title'))}" maxlength="180" aria-label="任务 ${i+1} 名称" ${r.status==='committed'?'readonly':''}><p>${e(t.reason)}</p><label class="revision-field-label">验收条件<textarea data-revision-item="${e(t.id)}" data-revision-field="acceptance" maxlength="1200" rows="2" ${r.status==='committed'?'readonly':''}>${e(itemValue(r,t,'acceptance'))}</textarea></label><div class="revision-task-sources">${citationsFor(r,t).length?citationsFor(r,t).map(c=>b(e(c.title)+' · L'+c.lineStart,'source','text-btn',`data-cite="${e(c.id)}" data-run="${e(r.id)}"`)).join(''):'<small>没有可引用片段；依据反馈与项目描述提出，仍需人工确认。</small>'}</div></article>`).join('')}${r.status==='committed'?'<div class="revision-committed">已保留原话、引用与验收条件，加入当前项目任务。</div>':b(a.questions.length?'先完成澄清，再确认任务':'确认所选任务，加入项目','commit','btn primary full',a.questions.length||running?'disabled':'')}</section>${retrievalMarkup(r)}`;
 }
 function page(){
  const d=ensure(),r=run(),history=getState().revisionRuns.filter(x=>x.projectId===project().id).slice().reverse().slice(0,5),tasks=getState().tasks.filter(t=>t.projectId===project().id);
  return `<div class="revision-page">${host.heading('FEEDBACK INTO ACTION','反馈工作台','把客户原话说清楚，用项目资料支撑每一个修改决定。',b('协作档案','open-history','btn')+b('管理设计资料','knowledge','btn')+'<button class="btn" data-atelier="connection">模型与 API</button>')}<div class="revision-steps"><div class="active"><span>01</span><strong>提交原话</strong><small>反馈 / 项目 / 版本</small></div><div class="${r?'active':''}"><span>02</span><strong>检索与澄清</strong><small>原文依据 / 待确认问题</small></div><div class="${r?.status==='ready'||r?.status==='committed'?'active':''}"><span>03</span><strong>确认修改任务</strong><small>执行对象 / 验收条件</small></div></div><div class="revision-layout"><aside class="revision-intake panel"><div class="section-heading"><h2>客户反馈</h2><span class="badge">保留原话</span></div><div class="field"><label for="rev-source">反馈来源</label><input id="rev-source" data-revision-draft="source" value="${e(d.source)}" maxlength="120" placeholder="客户评审 / 导师反馈"></div><div class="field"><label for="rev-version">关联版本</label><select id="rev-version" data-revision-draft="versionId"><option value="">暂不关联</option>${ownVersions().map(v=>`<option value="${e(v.id)}" ${d.versionId===v.id?'selected':''}>${e(v.name)}</option>`).join('')}</select></div><div class="field"><label for="rev-feedback">原始意见</label><textarea id="rev-feedback" data-revision-draft="text" rows="7" maxlength="6000" placeholder="例如：品牌更突出、颜色更暖，但必须保留原有信息…">${e(d.text)}</textarea></div><div class="revision-inline-actions">${b('填入反馈示例','example','text-btn')}<span>${docs().length} 份项目资料</span></div><div class="field"><label for="rev-method">资料检索方式</label><select id="rev-method" data-revision-draft="method"><option value="bm25" ${d.method==='bm25'?'selected':''}>本地文字检索 · BM25</option><option value="local-bge" ${d.method==='local-bge'?'selected':''} ${embedding.available?'':'disabled'}>本地 Embedding · 可选</option></select><small class="muted">${e(embedding.message)}</small></div><div class="revision-intake-actions">${b(running&&currentAction==='analyze'?'正在检索与分析…':'检索并分析反馈','analyze','btn primary full',running?'disabled':'')}${b(running&&currentAction==='retrieve'?'正在检索…':'先检索资料（无需 Key）','retrieve','btn full',running?'disabled':'')}${running?b('取消等待','cancel','text-btn'):''}</div><p class="revision-fineprint">分析调用你配置的对话 API。仅发送当前项目的文字与相关片段；任务须确认后写入。</p>${d.parentRunId?`<div class="revision-brief"><span class="eyebrow">PREVIOUS ROUND</span><strong>延续上一轮反馈</strong><p>${e(getState().revisionRuns.find(x=>x.id===d.parentRunId)?.analysis?.summary||'上一轮的实际执行记录已保留。')}</p>${b('查看上一轮','open-history','text-btn',`data-run="${e(d.parentRunId)}"`)}</div>`:''}<div class="revision-brief"><span class="eyebrow">CURRENT BRIEF</span><strong>${e(project().name)}</strong><p>${e(project().brief||'尚未填写项目 Brief。')}</p></div></aside><section class="revision-output panel" id="revision-output" aria-live="polite">${output()}</section></div><div class="revision-bottom"><section class="panel"><div class="section-heading"><h2>分析档案</h2><span class="muted small">${getState().revisionRuns.filter(x=>x.projectId===project().id).length} 轮</span></div>${history.map(x=>`<div class="revision-history-row"><div><strong>${e(x.source||'客户反馈')}</strong><small>${e(formatRecordTime(x.createdAt))} · ${e(statuses[x.status])}</small><p>${e(x.feedback.slice(0,90))}</p></div>${b('查看记录','history','text-btn',`data-run="${e(x.id)}"`)}</div>`).join('')||'<p class="muted">检索、澄清与计划会保留在当前项目，并进入 JSON 备份。</p>'}</section><section class="panel"><div class="section-heading"><h2>项目修改任务</h2><span class="muted small">${tasks.length} 项</span></div>${tasks.slice(0,8).map(t=>`<article class="revision-saved-task">${host.taskRow(t)}${t.acceptance?`<p><strong>验收</strong> ${e(t.acceptance)}</p>`:''}${t.evidence?.length?`<small>${t.evidence.map(c=>e(c.title)+' · L'+c.lineStart).join(' / ')}</small>`:''}</article>`).join('')||'<p class="muted">澄清完成并确认后，任务会出现在这里。</p>'}</section></div></div>`;
 }
 function knowledgePage(){
  ensure();const list=docs();
  return `<div class="revision-page knowledge-page">${host.heading('DESIGN KNOWLEDGE','设计资料库','批量整理品牌规范、研究摘录与案例原文，让设计判断可以追溯。',b('处理客户反馈','review','btn primary'))}<section class="knowledge-search panel"><div><span class="eyebrow">RESEARCH WITH EVIDENCE</span><h2>先找到依据，再展开设计。</h2></div><div class="knowledge-query-row"><input id="knowledge-query" value="${e(knowledgeQuery)}" maxlength="500" placeholder="例如：品牌海报如何建立清晰的信息层级？" aria-label="检索设计资料">${b(knowledgeBusy?'正在检索…':'检索原文','search-knowledge','btn primary',knowledgeBusy?'disabled':'')}</div>${knowledgeResult?retrievalMarkup(knowledgeResult):'<p class="revision-fineprint">仅检索当前项目原文，返回来源和行号；这一步不调用付费模型。</p>'}<label class="btn knowledge-batch-import">批量导入 TXT / MD<input id="knowledge-batch" type="file" accept=".txt,.md" multiple hidden></label> ${b('收录品牌案例摘录','case-sources','btn')}</section><div class="knowledge-overview"><div><span class="eyebrow">PROJECT SOURCES</span><strong>${list.length}<small> / 200 份</small></strong></div><p>资料按项目隔离。检索返回连续原文、来源和行号；网页链接仅作为来源记录，不自动抓取。</p><span class="badge">${list.filter(d=>d.example).length} 份教学示例</span></div><div class="knowledge-layout"><section class="panel"><div class="section-heading"><h2>${editor.id?'编辑资料':'添加项目资料'}</h2>${editor.id?b('取消编辑','clear-editor','text-btn'):''}</div><div class="field"><label for="knowledge-title">资料标题</label><input id="knowledge-title" data-knowledge-field="title" value="${e(editor.title)}" maxlength="160"></div><div class="knowledge-form-row"><div class="field"><label for="knowledge-kind">类型</label><select id="knowledge-kind" data-knowledge-field="kind">${Object.entries(kinds).map(([k,v])=>`<option value="${k}" ${editor.kind===k?'selected':''}>${v}</option>`).join('')}</select></div><div class="field"><label for="knowledge-source">原始来源 / 文件名</label><input id="knowledge-source" data-knowledge-field="source" value="${e(editor.source)}" maxlength="300" placeholder="品牌规范.md / 评审日期 / 原文链接"></div></div><div class="field"><label for="knowledge-text">原文正文</label><textarea id="knowledge-text" data-knowledge-field="text" rows="12" maxlength="64000" placeholder="粘贴原始文字，保持段落。最多 64000 字。">${e(editor.text)}</textarea></div><div class="knowledge-form-actions"><label class="btn">导入 TXT / MD<input id="knowledge-upload" type="file" accept=".txt,.md,text/plain,text/markdown" hidden></label>${b(editor.id?'保存修改':'保存到当前项目','save-document','btn primary')}</div><p class="revision-fineprint">资料保存在当前浏览器并随项目 JSON 导出。每项目最多 200 份，总计 200 万字；暂不解析 PDF 或图片。</p></section><section class="panel"><div class="section-heading"><h2>当前项目资料</h2>${b('添加教学示例','samples','text-btn')}</div><p class="revision-fineprint">示例为虚构 AETHER 项目的课堂资料，均有明确标记。可用自己的实际规范替换。</p>${list.map(d=>`<article class="knowledge-document"><div><span class="badge">${e(kinds[d.kind])}</span>${d.example?'<span class="badge">教学示例</span>':''}</div><h3>${e(d.title)}</h3><small>${sourceLabel(d.source)} · ${d.text.length} 字</small><p>${e(d.text.slice(0,120))}${d.text.length>120?'…':''}</p><footer>${b('编辑原文','edit-document','text-btn',`data-id="${e(d.id)}"`)}${b('移除','remove-document','text-btn',`data-id="${e(d.id)}"`)}</footer></article>`).join('')||'<div class="revision-empty"><h3>从项目 Brief 和一份规范开始。</h3><p>也可以载入教学示例，先验证检索和原文引用。</p></div>'}</section></div></div>`;
 }
 async function request(action,answers){
  if(running)return;const d=ensure(),p=project(),state=getState();
  if(!d.text.trim())throw Error('请先填写客户反馈。');
  if(state.revisionRuns.length>=60)throw Error('已保留 60 轮分析，请先导出归档。');
  const parent=state.revisionRuns.find(r=>r.id===(d.lastRunId||d.parentRunId)&&r.projectId===p.id);
  answers=answers??d.carryAnswers??[];answers=answers.filter(a=>d.text.includes(a.quote));
  if(answers.length>18)throw Error('本轮澄清较多，请先归档并整理为新的明确反馈。');
  d.text=d.text.trim();const version=state.versions.find(v=>v.id===d.versionId&&v.projectId===p.id),actualFingerprint=revisionFingerprint(state,p,d);
  const snapshotVersion=version?{id:version.id,name:version.name.slice(0,200),note:version.note.slice(0,3000)}:null;
  const payload={action,feedback:d.text,project:{id:p.id,name:p.name,brief:p.brief,audience:p.audience,keywords:p.keywords},documents:projectKnowledge(state,p.id),version:snapshotVersion,answers,method:d.method,
   previousRound:parent?.analysis?{id:parent.id,feedback:parent.feedback,summary:parent.analysis.summary,tasks:parent.analysis.items.map(t=>({title:t.title,acceptance:t.acceptance,status:state.tasks.find(x=>x.revisionRunId===parent.id&&x.quote===t.quote)?.status||'draft'}))}:undefined};
  let record={id:uid('revision'),projectId:p.id,action,feedback:d.text,source:d.source,versionId:d.versionId,versionSnapshot:snapshotVersion,inputSnapshot:{name:p.name.slice(0,160),brief:p.brief.slice(0,6000),audience:p.audience.slice(0,1000),keywords:p.keywords.slice(0,1000)},parentRunId:parent?.id||'',createdAt:now(),completedAt:'',fingerprint:actualFingerprint,status:'running',retrieval:null,analysis:null,answers:structuredClone(answers),draftAnswers:{},events:[]};
  appendAudit(record,{type:'request',name:action==='retrieve'?'资料检索请求':'反馈分析请求',status:'running',input:{feedback:record.feedback,versionId:record.versionId,answerCount:answers.length,parentRunId:record.parentRunId},summary:'已发起请求，等待实际结果。'});
  state.revisionRuns.push(record);d.lastRunId=record.id;d.parentRunId=parent?.id||'';
  running=true;currentAction=action;controller=new AbortController();const activeController=controller;await persist();render();
  try{
   let response;
   if(action==='analyze')response=await host.analyze(payload,activeController.signal);
   else{const r=await fetch('/api/revisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:activeController.signal});response=await r.json();if(!r.ok){const error=Error(response.error?.message||'资料检索未完成。');error.execution=response.error?.execution;error.retrieval=response.error?.retrieval;throw error;}}
   record=getState().revisionRuns.find(r=>r.id===record.id)||record;
   if(activeController.signal.aborted)throw new DOMException('Aborted','AbortError');
   if(project().id!==p.id||actualFingerprint!==revisionFingerprint(getState(),p,d)){const error=new DOMException('上下文已更新','AbortError');throw error;}
   const candidate={...record,status:action==='retrieve'?'retrieved':response.status,retrieval:response.retrieval,analysis:response.analysis||null,proposedAnalysis:response.analysis?structuredClone(response.analysis):undefined,answers:response.answers||answers,completedAt:timestamp()};
   if(!validRun(candidate,new Set(getState().projects.map(p=>p.id)),getState().versions))throw Error('返回的计划或引文格式不正确，未保存为可执行任务。');
   Object.assign(record,candidate);for(const event of response.execution||[])appendAudit(record,event);
   appendAudit(record,{type:'state',name:'本轮结果',status:'succeeded',output:{status:record.status,questionCount:record.analysis?.questions.length||0,taskCount:record.analysis?.items.length||0},summary:record.status==='awaiting_clarification'?'需先澄清；尚未写入任务。':'实际结果已保存。'});
   d.carryAnswers=structuredClone(record.answers);await persist();
  }catch(error){
   record=getState().revisionRuns.find(r=>r.id===record.id)||record;
   record.status=error.name==='AbortError'?'cancelled':'failed';record.completedAt=timestamp();record.analysis=null;delete record.proposedAnalysis;
   if(error.retrieval&&validRetrieval(error.retrieval))record.retrieval=error.retrieval;
   for(const event of error.execution||[])appendAudit(record,event);
   appendAudit(record,{type:'state',name:'请求结束',status:record.status==='cancelled'?'cancelled':'failed',summary:record.status==='cancelled'?'请求已取消，未收到完整执行结果。':'本轮未完成，可查看已返回的工具结果并重试。',output:record.status==='failed'?safeRecord(error.message):'未自动重发请求'});
   await persist();toast(record.status==='cancelled'?'已取消等待；供应商可能已开始处理。':error.message||'本轮未完成');
  }finally{running=false;currentAction='';if(controller===activeController)controller=null;render();}
 }
 function loadRun(runId,{nextRound=false}={}){
  const r=getState().revisionRuns.find(x=>x.id===runId&&x.projectId===project().id);if(!r)throw Error('没有找到当前项目的记录。');
  controller?.abort();if(nextRound)project().activeRevisionRunId='';const d=ensure();d.text=nextRound?'':r.feedback;d.source=r.source;d.versionId=nextRound?(r.resultVersionIds?.at(-1)||r.versionId):r.versionId;d.method=r.retrieval?.method||'bm25';d.parentRunId=r.id;d.carryAnswers=nextRound?[]:structuredClone(r.answers);
  d.lastRunId=!nextRound&&r.fingerprint===revisionFingerprint(getState(),project(),d)?r.id:'';persist();navigate('review');
 }
 function showSource(runId,citeId){const r=getState().revisionRuns.find(r=>r.id===runId&&r.projectId===project().id),c=r?.retrieval.citations.find(c=>c.id===citeId);if(!c)return;modal(e(c.title),e(`${c.source} · 原文 L${c.lineStart}–${c.lineEnd}${c.example?' · 教学示例':''}`),`<p class="revision-fineprint">这是本轮检索时保存的连续原文片段。</p><pre class="revision-source-text">${e(c.excerpt)}</pre>`,b('关闭','close','btn'));}
 async function handle(action,el){
  if(action==='search-knowledge'){
   if(knowledgeBusy)return;const query=knowledgeQuery.trim(),p=project();if(!query)throw Error('请先输入一个具体的设计问题。');if(getState().revisionRuns.length>=60)throw Error('分析档案容量已满，请先导出整理。');knowledgeBusy=true;render();
   try{const response=await fetch('/api/revisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'retrieve',feedback:query,project:{id:p.id,name:p.name,brief:p.brief,audience:p.audience,keywords:p.keywords},documents:projectKnowledge(getState(),p.id),method:'bm25'})}),data=await response.json();if(!response.ok)throw Error(data.error?.message||'检索未完成。');if(project().id!==p.id)return;
    const r={id:uid('knowledge-search'),projectId:p.id,action:'retrieve',feedback:query,source:'品牌资料库检索',versionId:'',createdAt:now(),fingerprint:revisionFingerprint(getState(),p,{text:query,source:'品牌资料库检索',versionId:'',method:'bm25'}),status:'retrieved',retrieval:data.retrieval,analysis:null,answers:[],events:[]};for(const event of data.execution||[])appendAudit(r,event);if(!validRun(r,new Set(getState().projects.map(p=>p.id)),getState().versions))throw Error('检索结果格式无效。');getState().revisionRuns.push(r);knowledgeResult=r;await persist();
   }finally{knowledgeBusy=false;render();}return;
  }
  if(action==='open-history'){host.openHistory(el.dataset.run);return;}
  if(action==='retry'){loadRun(el.dataset.run);await request(getState().revisionRuns.find(r=>r.id===el.dataset.run)?.action||'analyze');return;}
  if(action==='knowledge'){navigate('knowledge');return;}if(action==='review'){navigate('review');return;}if(action==='close'){closeModal();return;}if(action==='cancel'){controller?.abort();return;}
  if(action==='example'){ensure().text=sample;ensure().source='客户评审 · 课堂样例';invalidate();render();return;}
  if(action==='analyze'||action==='retrieve'){await request(action);return;}
  if(action==='clarify'){const r=run();if(!r||!r.analysis.questions.length)return;const extra=r.analysis.questions.map(q=>({question:q.question,quote:q.quote,answer:r.draftAnswers?.[q.id]?.trim()||''}));if(extra.some(a=>!a.answer))throw Error('请先完整回答所有澄清问题。');await request('analyze',[...r.answers,...extra]);return;}
  if(action==='commit'){
   const r=run();if(!r)throw Error('请重新分析当前反馈。');const state=structuredClone(getState()),copy=state.revisionRuns.find(x=>x.id===r.id),selected=[...document.querySelectorAll('[data-revision-select]:checked')].map(x=>x.dataset.revisionSelect);
   for(const t of copy.analysis.items)for(const key of ['title','acceptance']){const value=itemValue(r,t,key).trim();if(!value)throw Error('请填写任务标题和验收条件。');t[key]=value;}
   const result=commitRevision(state,r.id,revisionFingerprint(getState(),project(),ensure()),selected,{uid,date:host.date});host.setState(result.state);host.log(`确认反馈计划，加入 ${result.taskIds.length} 个任务`);itemEdits.delete(r.id);const saved=await persist();render();if(saved)toast(`已确认并保存 ${result.taskIds.length} 个修改任务`);return;
  }
  if(action==='source'){showSource(el.dataset.run,el.dataset.cite);return;}
  if(action==='history'){host.openHistory(el.dataset.run);return;}
  if(action==='export-run'){const r=getState().revisionRuns.find(x=>x.id===el.dataset.run&&x.projectId===project().id);if(r)host.download('rebrief-revision.json',JSON.stringify(r,null,2),'application/json');return;}
  if(action==='case-sources'){
   const added=caseDocuments();
   await addDocuments(added,`已收录 ${added.length} 个案例的发布方摘录与来源`);
   return;
  }
  if(action==='samples'){
   const existing=new Set(docs().map(doc=>doc.id));
   const added=sampleKnowledge(project().id).filter(doc=>!existing.has(doc.id));
   await addDocuments(added,`已添加 ${added.length} 份教学示例资料`);
   return;
  }
  if(action==='clear-editor'){editor={id:'',title:'',source:'',kind:'guideline',text:''};render();return;}
  if(action==='edit-document'){const doc=docs().find(d=>d.id===el.dataset.id);if(doc){editor={...doc};render();document.getElementById('knowledge-title')?.focus();}return;}
  if(action==='remove-document'){const doc=docs().find(d=>d.id===el.dataset.id);if(!doc)return;getState().knowledge=getState().knowledge.filter(d=>d.id!==doc.id);if(editor.id===doc.id)editor={id:'',title:'',source:'',kind:'guideline',text:''};invalidate();await persist();render();toast('已移除资料，历史分析保留原文快照');return;}
  if(action==='save-document'){
   if(!editor.title.trim()||!editor.source.trim()||!editor.text.trim())throw Error('请填写标题、来源和原文。');
   const existing=docs().find(d=>d.id===editor.id),total=docs().filter(d=>d.id!==editor.id).reduce((n,d)=>n+d.text.length,0)+editor.text.length;
   if(editor.text.length>64000||getState().knowledge.filter(d=>d.id!==editor.id).reduce((n,d)=>n+d.text.length,0)+editor.text.length>4000000||total>2000000||!existing&&(docs().length>=200||getState().knowledge.length>=1000))throw Error('资料超过大小或数量限制。');
   const doc={id:existing?.id||uid('knowledge'),projectId:project().id,title:editor.title.trim(),source:editor.source.trim(),text:editor.text,kind:editor.kind,example:existing?.example||false};
   if(existing)Object.assign(existing,doc);else getState().knowledge.push(doc);editor={id:'',title:'',source:'',kind:'guideline',text:''};invalidate();await persist();render();toast('资料已保存，下一轮将重新检索');return;
  }
 }
 document.addEventListener('click',ev=>{const el=ev.target.closest('[data-revision]');if(el)handle(el.dataset.revision,el).catch(err=>toast(err.message||'操作未完成'));});
 document.addEventListener('input',ev=>{
  const el=ev.target;if(el.id==='knowledge-query')knowledgeQuery=el.value;if(el.dataset.revisionDraft){ensure()[el.dataset.revisionDraft]=el.value;invalidate();}
  if(el.dataset.knowledgeField)editor[el.dataset.knowledgeField]=el.value;
  if(el.dataset.revisionAnswer){const r=run();if(r){r.draftAnswers||={};r.draftAnswers[el.dataset.revisionAnswer]=el.value;scheduleSave();const button=document.querySelector('[data-revision="clarify"]');if(button)button.disabled=running||r.analysis.questions.some(q=>!r.draftAnswers[q.id]?.trim());}}
  if(el.dataset.revisionItem){const r=run();if(r){const edits=itemEdits.get(r.id)||{};edits[el.dataset.revisionItem]||={};edits[el.dataset.revisionItem][el.dataset.revisionField]=el.value;itemEdits.set(r.id,edits);}}
 });
 document.addEventListener('change',ev=>{
  const el=ev.target;if(el.dataset.revisionDraft){ensure()[el.dataset.revisionDraft]=el.value;invalidate();}if(el.dataset.knowledgeField)editor[el.dataset.knowledgeField]=el.value;
  if(el.id==='knowledge-batch'){
   const files=[...(el.files||[])],pid=project().id;if(!files.length)return;
   (async()=>{if(files.length>200)throw Error('单次最多导入 200 份原文。');const added=[];for(const file of files){if(!/[.](txt|md)$/i.test(file.name)||file.size>256000)throw Error('每份文件需为不超过 256 KB 的 TXT / MD。');const text=await file.text();if(!text.trim()||text.length>64000)throw Error(file.name+' 正文为空或超过 64000 字。');if(projectKnowledge(getState(),pid).some(d=>d.source===file.name&&d.text===text)||added.some(d=>d.source===file.name&&d.text===text))continue;added.push({id:uid('knowledge'),projectId:pid,title:file.name.replace(/[.](txt|md)$/i,'').slice(0,160),source:file.name.slice(0,300),text,kind:'guideline',example:false});}
    if(project().id!==pid)return;const own=projectKnowledge(getState(),pid),all=getState().knowledge;if(own.length+added.length>200||all.length+added.length>1000||own.reduce((n,d)=>n+d.text.length,0)+added.reduce((n,d)=>n+d.text.length,0)>2000000||all.reduce((n,d)=>n+d.text.length,0)+added.reduce((n,d)=>n+d.text.length,0)>4000000)throw Error('资料超过项目或工作空间容量，请分项目整理。');all.push(...added);invalidate();await persist();render();toast('已导入 '+added.length+' 份原文，重复资料已跳过。');})().catch(err=>toast(err.message));return;
  }
  if(el.id==='knowledge-upload'){const file=el.files?.[0];if(!file)return;if(file.size>256000||!/[.](txt|md)$/i.test(file.name)){toast('请导入不超过 256 KB 的 TXT 或 Markdown 文件。');return;}const pid=project().id;file.text().then(text=>{if(pid!==project().id)return;if(text.length>64000)throw Error('原文超过 64000 字，请分段整理。');editor={id:'',title:file.name.replace(/[.](txt|md)$/i,''),source:file.name,kind:'guideline',text};render();toast('已读取原文，请确认标题与来源后保存');}).catch(err=>toast(err.message));}
 });
 async function mount(){ensure();if(statusChecked)return;statusChecked=true;try{const r=await fetch('/api/knowledge/status');if(r.ok){embedding=await r.json();if(document.getElementById('rev-method')||document.querySelector('.knowledge-page'))render();}}catch{/* baseline remains available */}}
 function onProjectChange(){controller?.abort();knowledgeQuery='';knowledgeResult=null;editor={id:'',title:'',source:'',kind:'guideline',text:''};}
 return {page,knowledgePage,mount,onProjectChange,loadRun,isBusy:()=>running};
}
