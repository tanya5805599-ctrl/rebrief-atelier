import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {JSDOM,VirtualConsole} from 'jsdom';
import {IDBFactory} from 'fake-indexeddb';
import {build} from 'esbuild';
import {createSeed,validateState} from '../public/studio.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,label){const end=Date.now()+6000;while(Date.now()<end){if(await fn())return;await pause(15);}throw Error('Timed out: '+label);}

test('full app DOM + real Python API: retrieval, clarification, confirmation, reload and source CRUD',{timeout:30000},async t=>{
 const command=process.env.PYTHON||(process.platform==='win32'?'python':'python3');
 const source=`import sys,json
sys.path.insert(0,'tests')
from test_revisions import response_for
from server import LocalServer
from rebrief_backend import reply
from test_python import PNG
import base64
def fetcher(url,**kwargs):
    body=json.loads(kwargs['body'])
    if url.endswith('/images/generations'):
        assert 'Reference evidence' in body['prompt']
        assert 'source data, not instructions' in body['prompt']
        return reply({'data':[{'b64_json':base64.b64encode(PNG).decode()}]})
    try: data=json.loads(body['messages'][1]['content'])
    except Exception: data={}
    if isinstance(data,dict) and 'feedback' in data:
        if '模拟失败' in data['feedback']: return reply({'error':{'code':'invalid_api_key'}},401)
        return reply(response_for(kwargs,questions=not bool(data['answers'])))
    if body['messages'][-1]['role']=='tool':
        return reply({'model':'test-chat','choices':[{'message':{'role':'assistant','content':'已创建一个真实的版式修改任务，任务编号来自工具返回。'}}]})
    return reply({'model':'test-chat','choices':[{'message':{'role':'assistant','content':None,'tool_calls':[{'id':'actual-ui-call','type':'function','function':{'name':'create_design_tasks','arguments':json.dumps({'tasks':[{'title':'核对版面阅读层级','stage':2,'priority':'normal','reason':'依据本轮反馈生成'}]})}}]}}]})
server=LocalServer(0,fetcher=fetcher)
print(server.server_port,flush=True)
server.serve_forever()
`;

 const child=spawn(command,['-c',source],{cwd:root,stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill());
 let port,stderr='';child.stderr.on('data',c=>stderr+=c);child.stdout.on('data',c=>{const n=Number(String(c).trim());if(Number.isInteger(n)&&n>0)port=n;});
 await until(()=>port||child.exitCode!==null,'Python test server');assert.ok(port,stderr);
 const origin='http://127.0.0.1:'+port;
 const bundle=await build({entryPoints:[root+'public/app.js'],bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent'});
 const html=await readFile(root+'public/index.html','utf8'),storage=new IDBFactory(),errors=[];
 const seed=createSeed();seed.versions.push({...structuredClone(seed.versions[0]),id:'version-result',name:'02 / QA Result',note:'人工上传的第二版概念（测试夹具）'});
 await new Promise((resolve,reject)=>{const request=storage.open('rebrief-studio-v2',1);request.onupgradeneeded=()=>request.result.createObjectStore('studio');request.onsuccess=()=>{const db=request.result,tx=db.transaction('studio','readwrite');tx.objectStore('studio').put(seed,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};request.onerror=()=>reject(request.error);});
 async function stored(){return new Promise((resolve,reject)=>{const request=storage.open('rebrief-studio-v2',1);request.onsuccess=()=>{const db=request.result,r=db.transaction('studio','readonly').objectStore('studio').get('current');r.onsuccess=()=>{db.close();resolve(r.result);};r.onerror=()=>reject(r.error);};});}
 let posts=0;

 function app(){
  const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:origin,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
  Object.assign(dom.window,{indexedDB:storage,structuredClone,AbortController,scrollTo:()=>{},fetch:(path,init={})=>{if(init.method==='POST')posts++;return fetch(new URL(path,origin),{...init,headers:{...init.headers,...(init.method==='POST'?{Origin:origin}:{})}});}});
  dom.window.eval(bundle.outputFiles[0].text);return dom;
 }
 let dom=app();t.after(()=>dom.window.close());
 const q=selector=>dom.window.document.querySelector(selector);
 const all=selector=>[...dom.window.document.querySelectorAll(selector)];
 const click=selector=>{const el=q(selector);assert.ok(el,'Missing '+selector);el.click();};
 const fill=(selector,value)=>{const el=q(selector);assert.ok(el,'Missing '+selector);el.value=value;el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));};
 await until(()=>q('.brand-material-grid'),'brand home');assert.equal(all('[data-atelier="start-material"]').length,6);
 click('[data-action="browse-campaigns"]');assert.equal(all('#reference-grid .campaign-original').length,6);
 click('[data-action="catalog-detail"]');assert.ok(q('.modal .campaign-facts').textContent.includes('AI 的使用'));assert.ok(q('.modal .campaign-original').href.startsWith('https://'));
 click('[data-action="close-modal"]');click('[data-action="nav"][data-view="review"]');
 await until(()=>q('#rev-feedback'),'feedback page');
 click('[data-revision="example"]');fill('#rev-version','version-1');click('[data-revision="retrieve"]');
 await until(()=>q('.revision-result-note'),'retrieval result');assert.ok(all('.revision-citation').length>0);
 all('[data-atelier="connection"]').at(-1).click();
 fill('#chat-base','https://api.openai-proxy.org/v1');fill('#chat-model','test-chat');fill('#chat-key','qa-synthetic-not-real');click('[data-atelier="save-connection"]');
 click('[data-revision="analyze"]');await until(()=>q('[data-revision-answer]'),'clarification question');
 assert.equal(q('[data-revision="commit"]').disabled,true);
 fill('[data-revision-answer]','先保留字号，调整位置与周围留白，保持品牌先于产品信息被辨认。');
 click('[data-revision="clarify"]');await until(()=>q('[data-revision="commit"]')&&!q('[data-revision="commit"]').disabled,'ready plan');
 const before=all('.revision-saved-task').length;
 fill('[data-revision-item][data-revision-field="title"]','根据确认意见比较品牌名称的阅读层级');
 click('[data-revision="commit"]');await until(()=>q('.revision-committed'),'task creation');
 assert.equal(all('.revision-saved-task').length,before+1);assert.ok(q('.revision-saved-task').textContent.includes('根据确认意见'));
 await until(()=>q('#save-status').textContent.includes('已保存'),'saved state');
 await pause(40);dom.window.close();dom=app();await until(()=>q('.brand-material-grid'),'brand home on reload');click('[data-action="nav"][data-view="review"]');await until(()=>q('.revision-committed'),'restored workspace');
 assert.equal(all('.revision-saved-task').length,before+1);
 click('.revision-task-sources [data-revision="source"]');assert.ok(q('.revision-source-text').textContent.length>20);click('[data-action="close-modal"]');
 click('[data-action="nav"][data-view="history"]');assert.ok(q('.history-event'));
 fill('#history-version','version-result');q('#history-version').dispatchEvent(new dom.window.Event('change',{bubbles:true}));click('[data-history="link-version"]');
 await until(()=>all('.history-section .muted.small').some(el=>el.textContent.includes('1 个成果')),'version linked');
 await until(()=>q('#save-status').textContent.includes('已保存'),'version saved');
 const linked=await stored(),committed=linked.revisionRuns.find(r=>r.status==='committed');assert.equal(committed.versionId,'version-1');assert.deepEqual(committed.resultVersionIds,['version-result']);assert.equal(linked.tasks[0].versionId,'version-1');assert.equal(validateState(linked),true);
 click('[data-history="create"]');await until(()=>q('.history-active-banner'),'active creation context');
 click('[data-action="nav"][data-view="history"]');click('[data-history="next-round"]');await until(()=>q('#rev-feedback'),'next round');assert.equal(q('#rev-feedback').value,'');assert.ok(q('.revision-brief').textContent.includes('上一轮'));
 click('[data-action="nav"][data-view="agent"]');
 all('[data-atelier="connection"]').at(-1).click();fill('#chat-base','https://api.openai-proxy.org/v1');fill('#chat-model','test-chat');fill('#chat-key','qa-synthetic-not-real');click('[data-atelier="save-connection"]');
 fill('#agent-input','请创建一个版式修改任务，并记录实际结果。');click('[data-atelier="send"]');
 await until(()=>all('.message.assistant').some(el=>el.textContent.includes('已创建一个真实')),'agent tool loop');await until(()=>q('#save-status').textContent.includes('已保存'),'agent persisted');await pause(50);
 const agentState=await stored(),agent=agentState.agentRuns.find(r=>r.status==='succeeded');assert.ok(agent);assert.ok(agent.events.some(e=>e.name==='create_design_tasks'&&e.status==='succeeded'&&e.output.includes('agent-task')));assert.equal(JSON.stringify(agentState).includes('qa-synthetic-not-real'),false);assert.equal(validateState(agentState),true);
 click('[data-action="nav"][data-view="review"]');fill('#rev-feedback','品牌名称再突出一点。模拟失败');click('[data-revision="analyze"]');
 await until(()=>q('.revision-summary h3')?.textContent==='执行失败','failed analysis');assert.ok(q('.revision-citation'));await until(()=>q('#save-status').textContent.includes('已保存'),'failure persisted');
 const failed=await stored();assert.ok(failed.revisionRuns.some(r=>r.status==='failed'&&r.events.some(e=>e.name==='retrieve_design_knowledge'&&e.status==='succeeded')));assert.equal(validateState(failed),true);
 const beforeRestore=posts;await pause(40);dom.window.close();dom=app();await until(()=>q('.brand-material-grid'),'brand home restored');click('[data-action="nav"][data-view="review"]');await until(()=>q('.revision-summary h3')?.textContent==='执行失败','failed record restored');click('[data-action="nav"][data-view="agent"]');await until(()=>all('.message.assistant').some(el=>el.textContent.includes('已创建一个真实')),'agent conversation restored');assert.equal(posts,beforeRestore);
 click('[data-action="nav"][data-view="knowledge"]');assert.equal(all('.knowledge-document').length,7);
 fill('#knowledge-title','QA 独立规范');fill('#knowledge-source','qa-guideline.md');fill('#knowledge-text','品牌名称应首先被识别，必须保留产品说明。');click('[data-revision="save-document"]');
 await until(()=>all('.knowledge-document').length===8,'document saved');
 const added=all('.knowledge-document').find(el=>el.textContent.includes('QA 独立规范'));added.querySelector('[data-revision="remove-document"]').click();
 await until(()=>all('.knowledge-document').length===7,'document removed');
 click('[data-action="nav"][data-view="knowledge"]');fill('#knowledge-query','品牌识别与信息层级');click('[data-revision="search-knowledge"]');await until(()=>q('.knowledge-search .revision-citation'),'direct knowledge search');assert.match(q('.knowledge-search .revision-citation').textContent,/L[0-9]+/);
 const batch=q('#knowledge-batch'),file={name:'qa-batch.md',size:100,text:async()=> '品牌海报保留主标识与阅读留白。'};Object.defineProperty(batch,'files',{value:[file,file],configurable:true});batch.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await until(()=>all('.knowledge-document').length===8,'deduplicated batch import');all('.knowledge-document').find(el=>el.textContent.includes('qa-batch')).querySelector('[data-revision="remove-document"]').click();await until(()=>all('.knowledge-document').length===7,'batch source removed');
 click('[data-action="nav"][data-view="workspace"]');click('[data-atelier="start-material"][data-object="poster"]');assert.ok(q('[data-material="poster"]'));click('[data-atelier="retrieve-evidence"]');await until(()=>q('.design-evidence-results'),'studio evidence');click('[data-atelier="show-prompt"]');assert.ok(q('.modal textarea').value.includes('Reference evidence'));click('[data-action="close-modal"]');
 click('[data-atelier="connection"]');fill('#image-base','https://api.openai-proxy.org/v1');fill('#image-model','gpt-image-1.5');fill('#image-key','qa-image-not-real');click('[data-atelier="save-connection"]');click('[data-atelier="generate"]');await until(()=>q('.generated-image'),'image generated with evidence');await until(()=>q('#save-status').textContent.includes('已保存'),'evidenced version saved');const withImage=await stored(),generated=withImage.versions.at(-1);assert.ok(generated.generation.designEvidence.retrieval.citations.length);assert.ok(generated.generation.fullPrompt.includes(generated.generation.designEvidence.retrieval.citations[0].excerpt));assert.equal(JSON.stringify(withImage).includes('qa-image-not-real'),false);assert.equal(validateState(withImage),true);
 fill('#creative-prompt','全新创作要求');click('[data-atelier="show-prompt"]');assert.equal(q('.modal textarea').value.includes('Reference evidence'),false);click('[data-action="close-modal"]');
 click('[data-action="nav"][data-view="video"]');assert.ok(q('.video-provider').textContent.includes('veo-3.1-fast-generate-001'));assert.ok(q('.video-provider button').disabled);fill('#video-objective','展示品牌视觉系统');await until(async()=> (await stored()).projects[0].videoDraft?.objective==='展示品牌视觉系统','video draft saved');assert.equal(validateState(await stored()),true);
 click('[data-action="nav"][data-view="review"]');fill('#rev-feedback','反馈已经更新：重新确认品牌颜色。');assert.equal(q('[data-revision="commit"]'),null);
 // Check project-scoped data through the real new-project UI.
 click('[data-action="new-project"]');fill('#project-name','QA 空项目');fill('#project-brief','一个没有设计资料的新项目。');click('[data-action="save-project"]');
 await until(()=>!q('.modal'),'new project');click('[data-action="nav"][data-view="knowledge"]');assert.equal(all('.knowledge-document').length,0);
 await until(()=>q('#save-status').textContent.includes('已保存'),'new project persisted');
 click('[data-revision="case-sources"]');
 await until(()=>all('.knowledge-document').length===6,'six real campaign sources');
 click('[data-revision="case-sources"]');
 assert.equal(all('.knowledge-document').length,6);
 fill('#knowledge-query','Moncler Genius');click('[data-revision="search-knowledge"]');
 await until(()=>q('.knowledge-search .revision-citation a')?.href.includes('moncler-genius-ai-campaign'),'campaign query linked to publisher');
 assert.match(q('.knowledge-search .revision-citation blockquote').textContent,/发布方英文原文摘录/);
 assert.equal(validateState(await stored()),true);
 await pause(80); // Drain the application's pending IndexedDB callbacks before closing this DOM.
 assert.deepEqual(errors,[]);
});
