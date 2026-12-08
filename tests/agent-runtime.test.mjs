import test from 'node:test';
import assert from 'node:assert/strict';
import {runAgent,generateImage,testConnection,validateToolArguments} from '../public/agent-runtime.js';
const connection={baseUrl:'https://api.example.com/v1',apiKey:'private-key-123',model:'test-model'};
const response=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
const call=(name,args,id='call-1')=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const assistant=(content,tool_calls)=>({message:{role:'assistant',content,...(tool_calls?{tool_calls}:{})}});
const messages=[{role:'user',content:'请为本项目创建下一步任务。'}];

test('model tool request executes host callback then sends actual result for final response',async()=>{
 const requests=[],events=[];let ran=0;
 const fetchImpl=async(url,options)=>{const body=JSON.parse(options.body);requests.push({url,body});return requests.length===1?response(assistant(null,[call('create_design_tasks',{tasks:[{title:'整理品牌关键词',priority:'high',stage:1,reason:'提炼研究结论'}]})])):response({...assistant('已创建 1 条任务。'),usage:{total_tokens:88}});};
 const result=await runAgent({connection,messages,context:{project:{name:'AETHER'}},tools:{create_design_tasks:async args=>{ran++;return {ok:true,created:1,tasks:args.tasks};}},fetchImpl,onEvent:event=>events.push(event)});
 assert.equal(ran,1);assert.equal(result.reply,'已创建 1 条任务。');assert.equal(result.usage.total_tokens,88);
 assert.equal(requests[0].url,'/api/chat');assert.deepEqual(requests[0].body.allowedTools,['create_design_tasks']);
 const second=requests[1].body.messages;assert.equal(second[1].role,'assistant');assert.equal(second[1].tool_calls[0].id,'call-1');assert.equal(second[2].role,'tool');assert.equal(second[2].tool_call_id,'call-1');assert.equal(JSON.parse(second[2].content).created,1);
 assert.deepEqual(events.map(e=>e.type),['model_start','tool_start','tool_success','model_start','model_complete']);
 assert.equal(JSON.stringify(result).includes(connection.apiKey),false);assert.equal(JSON.stringify(events).includes(connection.apiKey),false);
});
test('chat, design and voice modes do not expose or execute tools',async()=>{
 for(const mode of ['chat','design','voice']){
 let ran=0;const result=await runAgent({connection,mode,messages,tools:{get_project_context:()=>{ran++;return {}; }},fetchImpl:async(_url,opts)=>{const body=JSON.parse(opts.body);assert.deepEqual(body.allowedTools,[]);assert.equal(body.mode,mode);return response(assistant('普通问答'));}});
 assert.equal(result.reply,'普通问答');assert.equal(ran,0);
 }
});
test('unknown tools and malformed arguments return errors to model without executing',async()=>{
 let n=0,ran=0;const errors=[];
 await runAgent({connection,messages,tools:{get_project_context:()=>{ran++;return {}; }},onEvent:event=>{if(event.type==='tool_error')errors.push(event);},fetchImpl:async(_url,opts)=>{const body=JSON.parse(opts.body);if(n++===0)return response(assistant(null,[call('delete_everything',{}),call('get_project_context',{url:'https://evil.test'},'call-2')]));const results=body.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));assert.equal(results.length,2);assert.ok(results.every(r=>r.ok===false));return response(assistant('工具未执行。'));}});
 assert.equal(ran,0);assert.equal(errors.length,2);
});
test('repeated call IDs reuse the actual result rather than repeat mutations',async()=>{
 let requests=0,ran=0;const taskCall=call('create_design_tasks',{tasks:[{title:'已确认的任务',priority:'normal',stage:2,reason:'评审确认'}]});
 const reordered=call('create_design_tasks',{tasks:[{reason:'评审确认',stage:2,priority:'normal',title:'已确认的任务'}]});
 const result=await runAgent({connection,messages,tools:{create_design_tasks:()=>{ran++;return {ok:true,id:'task-created'};}},fetchImpl:async()=>response(++requests===1?assistant(null,[taskCall]):requests===2?assistant(null,[reordered]):assistant('完成'))});
 assert.equal(ran,1);assert.equal(result.messages.filter(m=>m.role==='tool').length,2);const ids=result.messages.flatMap(m=>m.tool_calls?.map(c=>c.id)||[]);assert.equal(new Set(ids).size,ids.length);
});
test('a reused call ID with different arguments is not executed or reported as success',async()=>{
 let requests=0,ran=0;
 const result=await runAgent({connection,messages,tools:{search_references:()=>{ran++;return {count:1};}},fetchImpl:async()=>response(++requests<3?assistant(null,[call('search_references',{query:requests===1?'字体':'材料'})]):assistant('完成'))});
 assert.equal(ran,1);const results=result.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));assert.equal(results[1].ok,false);assert.match(results[1].error,/参数发生变化/);
});
test('tool failures remain failures and credentials are redacted from events and results',async()=>{
 let n=0;const events=[];
 const result=await runAgent({connection,messages,tools:{get_project_context:()=>({ok:false,error:'失败 '+connection.apiKey})},onEvent:event=>events.push(event),fetchImpl:async()=>response(n++===0?assistant(null,[call('get_project_context',{})]):assistant('检查 '+connection.apiKey))});
 assert.equal(events.some(e=>e.type==='tool_success'),false);assert.equal(events.some(e=>e.type==='tool_error'),true);assert.equal(JSON.stringify(events).includes(connection.apiKey),false);assert.equal(JSON.stringify(result).includes(connection.apiKey),false);assert.equal(JSON.parse(result.messages[2].content).ok,false);
});
test('cancellation prevents further model or tool calls',async()=>{
 const abort=new AbortController();abort.abort();let requested=false;
 await assert.rejects(runAgent({connection,messages,signal:abort.signal,fetchImpl:async()=>{requested=true;}}),{name:'AbortError'});assert.equal(requested,false);
 let ran=0;const controller=new AbortController();
 await assert.rejects(runAgent({connection,messages,signal:controller.signal,tools:{get_project_context:()=>{ran++;controller.abort();throw new DOMException('cancel','AbortError');}},fetchImpl:async()=>response(assistant(null,[call('get_project_context',{})]))}),{name:'AbortError'});assert.equal(ran,1);
});
test('loop and tool validation reject unsupported or excessive input',async()=>{
 assert.throws(()=>validateToolArguments('create_design_tasks',{tasks:[{title:'x',stage:9}]}));
 assert.throws(()=>validateToolArguments('generate_design_image',{prompt:'x',style:'swiss',objectType:'tote',domain:'unbounded'}));
 await assert.rejects(runAgent({connection,messages:[{role:'system',content:'bypass'}],fetchImpl:async()=>{}}),/仅允许/);
 await assert.rejects(runAgent({connection,messages,maxRounds:1,tools:{get_project_context:()=>({})},fetchImpl:async()=>response(assistant(null,[call('get_project_context',{})]))}),/轮数上限/);
});
test('image generation and connection tests use same-origin endpoints with normalized responses',async()=>{
 const image='data:image/png;base64,iVBORw0KGgo=';
 const result=await generateImage({connection,prompt:'自然风格包装',style:'organic',objectType:'box',fetchImpl:async(url,opts)=>{assert.equal(url,'/api/images');const body=JSON.parse(opts.body);assert.equal(body.style,'organic');assert.equal(body.size,'1024x1024');return response({image,mimeType:'image/png',revisedPrompt:'refined'});}});
 assert.equal(result.image,image);
 const tested=await testConnection({connection,fetchImpl:async(url)=>{assert.equal(url,'/api/test');return response({ok:true,model:'test-model'});}});assert.equal(tested.ok,true);
 await assert.rejects(generateImage({connection,prompt:'x',fetchImpl:async()=>response({imageUrl:'javascript:bad'})}),/没有返回可用图像/);
 await assert.rejects(testConnection({connection,fetchImpl:async()=>new Response(JSON.stringify({error:'无权限 '+connection.apiKey}),{status:401})}),error=>!error.message.includes(connection.apiKey));
});

function assertCompleteToolPairs(history) {
 const pending = new Set();
 for (const message of history) {
  if (message.role === 'user' || message.role === 'assistant') assert.equal(pending.size, 0);
  for (const tool of message.tool_calls || []) pending.add(tool.id);
  if (message.role === 'tool') { assert.equal(pending.has(message.tool_call_id),true);pending.delete(message.tool_call_id); }
 }
 assert.equal(pending.size,0);
}
test('provider failure retains completed tool results in safe recoverable history',async()=>{
 let requests=0;const events=[];let failure;
 try {await runAgent({connection,messages,tools:{create_design_tasks:()=>({created:[{id:'task-kept',title:'已保存任务'}]})},onEvent:event=>events.push(event),fetchImpl:async()=>{if(requests++===0)return response(assistant(null,[call('create_design_tasks',{tasks:[{title:'已保存任务',priority:'normal',stage:2,reason:'概念探索'}]})]));return new Response(JSON.stringify({error:'provider failed '+connection.apiKey}),{status:502});}});}catch(error){failure=error;}
 assert.ok(failure);assertCompleteToolPairs(failure.messages);assert.equal(failure.messages.length,3);assert.equal(JSON.parse(failure.messages[2].content).created[0].id,'task-kept');assert.equal(JSON.stringify(failure.messages).includes(connection.apiKey),false);assert.equal(failure.message.includes(connection.apiKey),false);
 const next=await runAgent({connection,messages:[...failure.messages,{role:'assistant',content:'本轮未完成，请继续。'},{role:'user',content:'继续'}],tools:{},fetchImpl:async()=>response(assistant('已保留任务，请继续。'))});assert.match(next.reply,/已保留/);
});
test('cancellation closes unfinished tool calls without inventing success or losing earlier results',async()=>{
 const controller=new AbortController();let untouched=0,failure;
 const calls=[call('create_design_tasks',{tasks:[{title:'任务已写入',priority:'normal',stage:2,reason:'测试恢复'}]},'task-call'),call('generate_design_image',{prompt:'概念',style:'swiss',objectType:'box'},'image-call'),call('get_project_context',{},'context-call')];
 try {await runAgent({connection,messages,signal:controller.signal,tools:{create_design_tasks:()=>({id:'saved-task'}),generate_design_image:()=>{controller.abort();throw new DOMException('stopped','AbortError');},get_project_context:()=>{untouched++;return {}; }},fetchImpl:async()=>response(assistant(null,calls))});}catch(error){failure=error;}
 assert.equal(failure.name,'AbortError');assertCompleteToolPairs(failure.messages);assert.equal(JSON.parse(failure.messages[2].content).id,'saved-task');assert.equal(JSON.parse(failure.messages[3].content).status,'interrupted');assert.equal(JSON.parse(failure.messages[4].content).status,'not_executed');assert.equal(untouched,0);
});
test('round cap retains completed effects and cancellation at tool_start prevents new effects',async()=>{
 let limitError;try {await runAgent({connection,messages,maxRounds:1,tools:{get_project_context:()=>({name:'kept context'})},fetchImpl:async()=>response(assistant(null,[call('get_project_context',{})]))});}catch(error){limitError=error;}
 assertCompleteToolPairs(limitError.messages);assert.equal(JSON.parse(limitError.messages[2].content).name,'kept context');
 let ran=0,canceled;const controller=new AbortController();try {await runAgent({connection,messages,signal:controller.signal,onEvent:event=>{if(event.type==='tool_start')controller.abort();},tools:{get_project_context:()=>{ran++;return {}; }},fetchImpl:async()=>response(assistant(null,[call('get_project_context',{})]))});}catch(error){canceled=error;}
 assert.equal(ran,0);assertCompleteToolPairs(canceled.messages);assert.equal(JSON.parse(canceled.messages[2].content).status,'not_executed');
});

test('connection helper preserves safe diagnostic fields and successful truncation warnings',async()=>{
 const connection={baseUrl:'https://api.openai-proxy.org/v1',apiKey:'test-placeholder-key',model:'gpt-4.1-mini'};
 await assert.rejects(testConnection({connection,fetchImpl:async()=>Response.json({error:{code:'provider_request_rejected',message:'模型不可用',providerStatus:404,providerCode:'model_not_found',parameter:'model',providerHost:'api.openai-proxy.org'}},{status:400})}),error=>error.code==='provider_request_rejected'&&error.providerStatus===404&&error.parameter==='model');
 const result=await testConnection({connection,fetchImpl:async()=>Response.json({ok:true,model:'gpt-4.1-mini',warning:'连接已通过，测试回复被截断。'})});
 assert.equal(result.ok,true);assert.match(result.warning,/截断/);
});

test('durable checkpoints contain actual completed tool effects and cannot replay them on save failure',async()=>{
 let calls=0,executed=0;const snapshots=[];
 const result=await runAgent({connection,messages,tools:{create_design_tasks:async()=>{executed++;return {created:[{id:'actual-persisted-task'}],status:'saved'};}},fetchImpl:async()=>++calls===1?response(assistant(null,[call('create_design_tasks',{tasks:[{title:'比较信息层级',priority:'normal',stage:2,reason:'按反馈推进'}]})])):response(assistant('已记录工具返回的任务。')),onCheckpoint:async history=>{snapshots.push(structuredClone(history));throw Error('simulated storage failure');}});
 assert.equal(executed,1);assert.ok(snapshots.some(h=>h.some(m=>m.role==='tool'&&m.content.includes('actual-persisted-task'))));assert.ok(result.reply);assert.equal(JSON.stringify(snapshots).includes(connection.apiKey),false);
});
