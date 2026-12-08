/** Real, browser-side tool loop. Credentials are used only for the current API request. */
export const AGENT_TOOLS = Object.freeze([
  'get_project_context',
  'search_references',
  'create_design_tasks',
  'generate_design_image'
]);
const MODES = new Set(['chat', 'design', 'voice', 'agent']);
const MAX_TOOL_CALLS = 16;
const MAX_ARGUMENT_BYTES = 12000;
const MAX_TOOL_RESULT_CHARS = 24000;
const MAX_HISTORY_MESSAGES = 60;
const sensitiveName = /^(api[_-]?key|authorization|password|secret|access[_-]?token|refresh[_-]?token|connection|credential[s]?)$/i;
const validCallId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const abortError = () => new DOMException('操作已取消。', 'AbortError');
const assertNotAborted = signal => { if (signal?.aborted) throw abortError(); };
const isAbort = (error, signal) => signal?.aborted || error?.name === 'AbortError';
const string = (value, max, allowEmpty = false) => typeof value === 'string' && value.length <= max && (allowEmpty || value.trim().length > 0);
const ownKeysAllowed = (object, allowed) => Object.keys(object).every(key => allowed.includes(key));
function redactString(value, secret = '') {
  let result = String(value);
  if (secret) result = result.split(secret).join('[已隐藏密钥]');
  return result.replace(/Bearer\s+[^\s"'<>]+/gi, 'Bearer [已隐藏密钥]');
}
function sanitize(value, secret = '', depth = 0, forModel = false) {
  if (depth > 7) return '[层级已省略]';
  if (typeof value === 'string') {
    if (/^data:image\/[a-z+.-]+;base64,/i.test(value)) return '[图像已生成，图像数据保留在本地结果中]';
    return redactString(value, secret).slice(0, forModel ? 8000 : 2000);
  }
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 100).map(item => sanitize(item, secret, depth + 1, forModel));
  if (plainObject(value)) {
    const result = {};
    for (const [key, item] of Object.entries(value).slice(0, 80)) {
      if (sensitiveName.test(key)) continue;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      result[key] = sanitize(item, secret, depth + 1, forModel);
    }
    return result;
  }
  return null;
}
function serializeToolResult(value, secret) {
  const cleaned = sanitize(value, secret, 0, true);
  const text = JSON.stringify(cleaned ?? { ok: true });
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text;
  return JSON.stringify({ ok: true, resultTruncated: true, summary: text.slice(0, 16000) });
}
function argumentSignature(raw) {
  try {
    const sort = value => Array.isArray(value) ? value.map(sort) : plainObject(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])])) : value;
    return JSON.stringify(sort(JSON.parse(raw)));
  } catch { return raw; }
}
function recoverableHistory(history, secret, startedCalls) {
  const output = history.map(message => ({
    role: message.role,
    content: typeof message.content === 'string' ? redactString(message.content, secret) : null,
    ...(message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}),
    ...(message.tool_calls ? { tool_calls: message.tool_calls.map(call => ({ id: call.id, type: 'function', function: { name: call.function.name, arguments: redactString(call.function.arguments, secret) } })) } : {})
  }));
  const pending = new Map();
  for (const message of output) {
    for (const call of message.tool_calls || []) pending.set(call.id, call.function.name);
    if (message.role === 'tool') pending.delete(message.tool_call_id);
  }
  for (const [id] of pending) {
    const started = startedCalls.has(id);
    output.push({ role: 'tool', tool_call_id: id, content: JSON.stringify({ ok: false, status: started ? 'interrupted' : 'not_executed', error: started ? '本轮执行已停止，未收到此工具的完成结果；请核对项目中已保存的成果。' : '本轮执行在此工具开始前停止，此调用未执行。' }) });
  }
  // Leave room for the UI's failure notice and the next user message. Drop only
  // complete earlier turns, retaining all tool calls/results from this attempt.
  const size = () => output.reduce((total, message) => total + (message.content?.length || 0), 0);
  while (output.length > MAX_HISTORY_MESSAGES - 2 || size() > 150000) {
    const nextTurn = output.findIndex((message, index) => index > 0 && message.role === 'user');
    if (nextTurn < 0) break;
    output.splice(0, nextTurn);
  }
  // A single long tool turn can exceed the provider context budget. Keep every
  // call/result pairing and mark summaries as shortened rather than orphan it.
  if (size() > 150000) {
    for (const message of output.filter(item => item.role === 'tool' && item.content.length > 3000).sort((a, b) => b.content.length - a.content.length)) {
      if (size() <= 150000) break;
      let original; try { original = JSON.parse(message.content); } catch { original = {}; }
      message.content = JSON.stringify({ ok: original.ok !== false, resultTruncated: true, summary: message.content.slice(0, 2500) });
    }
  }
  return output;
}
function normalizedError(error, secret) {
  return redactString(error?.message || '工具执行失败。', secret).slice(0, 400);
}
function validateConnection(connection) {
  if (!plainObject(connection) || !string(connection.baseUrl, 2048) || !string(connection.apiKey, 10000) || !string(connection.model, 200)) {
    throw new Error('请先填写 API 地址、模型名称与 API Key。');
  }
  // Server revalidates network destinations. The browser does not contact providers directly.
  return { baseUrl: connection.baseUrl.trim(), apiKey: connection.apiKey.trim(), model: connection.model.trim() };
}
function initialHistory(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_HISTORY_MESSAGES) throw new Error('对话记录格式无效或过长，请开始新对话。');
  return messages.map(message => {
    if (!plainObject(message) || !['user', 'assistant', 'tool'].includes(message.role)) throw new Error('对话仅允许用户、助手与工具消息。');
    if (message.content !== null && !string(message.content, message.role === 'tool' ? 30000 : 20000, true)) throw new Error('对话消息内容无效。');
    const result = { role: message.role, content: message.content ?? null };
    if (message.role === 'tool') {
      if (!validCallId(message.tool_call_id)) throw new Error('工具消息缺少调用编号。');
      result.tool_call_id = message.tool_call_id;
    }
    if (message.role === 'assistant' && message.tool_calls !== undefined) result.tool_calls = normalizeCalls(message.tool_calls);
    return result;
  });
}
function normalizeCalls(calls) {
  if (!Array.isArray(calls) || calls.length > 4) throw new Error('模型返回了过多工具调用。');
  return calls.map(call => {
    if (!plainObject(call) || !validCallId(call.id) || call.type !== 'function' || !plainObject(call.function) || !string(call.function.name, 100) || !string(call.function.arguments, MAX_ARGUMENT_BYTES, true)) throw new Error('模型返回的工具调用格式无效。');
    return { id: call.id, type: 'function', function: { name: call.function.name, arguments: call.function.arguments } };
  });
}
export function validateToolArguments(name, args) {
  if (!AGENT_TOOLS.includes(name) || !plainObject(args)) throw new Error('工具名称或参数无效，未执行。');
  if (name === 'get_project_context') {
    if (!ownKeysAllowed(args, [])) throw new Error('项目上下文工具不接受额外参数。');
    return {};
  }
  if (name === 'search_references') {
    if (!ownKeysAllowed(args, ['query']) || !string(args.query, 500, true)) throw new Error('素材查询参数无效。');
    return { query: args.query.trim() };
  }
  if (name === 'create_design_tasks') {
    if (!ownKeysAllowed(args, ['tasks']) || !Array.isArray(args.tasks) || args.tasks.length < 1 || args.tasks.length > 8) throw new Error('一次可创建 1–8 条设计任务。');
    return { tasks: args.tasks.map(task => {
      if (!plainObject(task) || !ownKeysAllowed(task, ['title', 'priority', 'stage', 'reason']) || !string(task.title, 180) || !['normal', 'high'].includes(task.priority) || !Number.isInteger(task.stage) || task.stage < 0 || task.stage > 5 || !string(task.reason, 1000, true)) throw new Error('任务名称、优先级或阶段无效。');
      return { title: task.title.trim(), priority: task.priority, stage: task.stage, reason: task.reason.trim() };
    }) };
  }
  if (!ownKeysAllowed(args, ['prompt', 'style', 'objectType']) || !string(args.prompt, 6000) || !string(args.style, 100, true) || !string(args.objectType, 100, true)) throw new Error('生图工具参数无效。');
  return { prompt: args.prompt.trim(), style: args.style, objectType: args.objectType };
}
async function postApi(path, body, { signal, fetchImpl }) {
  assertNotAborted(signal);
  let response;
  try {
    response = await fetchImpl(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal, credentials: 'same-origin', cache: 'no-store' });
  } catch (error) {
    if (isAbort(error, signal)) throw abortError();
    throw new Error('请求未完成，请检查网络与服务状态。');
  }
  let payload;
  try { payload = await response.json(); } catch {
    throw new Error(`服务未返回有效 JSON（HTTP ${response.status}）。`);
  }
  assertNotAborted(signal);
  if (!response.ok || payload?.error) {
    const raw = typeof payload?.error === 'string' ? payload.error : payload?.error?.message || payload?.message;
    const fallback = response.status === 401 ? '连接未授权，请检查 API Key、服务地址与模型权限。' : response.status === 429 ? '请求过于频繁或额度不足，请稍后再试。' : `API 请求失败（HTTP ${response.status}）。`;
    const error=new Error(raw ? redactString(raw, body.connection?.apiKey).slice(0,400):fallback);
    error.status=response.status;
    const details=payload?.error;
    if(details&&typeof details==='object'){for(const k of ['code','providerCode','parameter','providerHost','endpoint'])if(typeof details[k]==='string')error[k]=redactString(details[k],body.connection?.apiKey).slice(0,180);if(Number.isInteger(details.providerStatus))error.providerStatus=details.providerStatus;}
    throw error;
  }
  return payload;
}
/**
 * Model decides whether to call tools. Hosts explicitly implement all local effects.
 * Tools receive (validatedArguments, { signal }); no credential is passed to them.
 */
export async function runAgent({ connection, mode = 'agent', messages, context = {}, tools = {}, onEvent, onCheckpoint, signal, fetchImpl = fetch, maxRounds = 5 }) {
  const activeConnection = validateConnection(connection);
  if (!MODES.has(mode)) throw new Error('对话模式无效。');
  const history = initialHistory(messages).map(message => ({...message, content: typeof message.content === 'string' ? redactString(message.content, activeConnection.apiKey) : message.content, ...(message.tool_calls ? {tool_calls: message.tool_calls.map(call => ({...call, function: {...call.function, arguments: redactString(call.function.arguments, activeConnection.apiKey)}}))} : {})}));
  const allowedTools = mode === 'agent' ? AGENT_TOOLS.filter(name => typeof tools[name] === 'function') : [];
  const rounds = Math.min(5, Math.max(1, Math.floor(maxRounds) || 5));
  const completedCalls = new Map();
  const startedCalls = new Set();
  const usedCallIds = new Set(history.flatMap(message => message.tool_calls?.map(call => call.id) || []));
  let duplicateSequence = 0;
  let callsCount = 0;
  let usage;
  const emit = async event => {
    if (typeof onEvent !== 'function') return;
    try { await onEvent(sanitize(event, activeConnection.apiKey)); } catch { /* UI callbacks must not replay tool effects. */ }
  };
  const checkpoint = async () => {
    if (typeof onCheckpoint !== 'function') return;
    try { await onCheckpoint(recoverableHistory(history, activeConnection.apiKey, startedCalls)); } catch { /* Saving a checkpoint must not replay effects. */ }
  };
  try {
  for (let round = 0; round < rounds; round++) {
    assertNotAborted(signal);
    if (history.length > MAX_HISTORY_MESSAGES || history.reduce((total, message) => total + (message.content?.length || 0), 0) > 160000) throw new Error('工具执行记录过长，请开始新对话。');
    await emit({ type: 'model_start', round: round + 1 });
    const payload = await postApi('/api/chat', { connection: activeConnection, mode, messages: history, context, allowedTools }, { signal, fetchImpl });
    const message = payload?.message;
    if (!plainObject(message) || message.role !== 'assistant' || (message.content !== null && !string(message.content, 100000, true))) throw new Error('模型回复格式无效。');
    const calls = message.tool_calls ? normalizeCalls(message.tool_calls).map(call => ({...call, function: {...call.function, arguments: redactString(call.function.arguments, activeConnection.apiKey)}})) : [];
    const sourceCallIds = calls.map(call => call.id);
    for (const call of calls) {
      if (usedCallIds.has(call.id)) {
        const baseId = call.id.slice(0, 100);
        do { call.id = baseId + '_repeat_' + (++duplicateSequence); } while (usedCallIds.has(call.id));
      }
      usedCallIds.add(call.id);
    }
    const assistant = { role: 'assistant', content: typeof message.content === 'string' ? redactString(message.content, activeConnection.apiKey).slice(0, 20000) : null, ...(calls.length ? { tool_calls: calls } : {}) };
    history.push(assistant);
    usage = payload.usage ? sanitize(payload.usage, activeConnection.apiKey) : usage;
    if (!calls.length) {
      await checkpoint();
      const reply = assistant.content || '模型未返回文字回复。';
      await emit({ type: 'model_complete', text: reply, usage });
      return { messages: history, reply, usage };
    }
    if (mode !== 'agent') throw new Error('当前对话模式不允许工具调用，请切换到工具 Agent。');
    for (const [callIndex, call] of calls.entries()) {
      const sourceCallId = sourceCallIds[callIndex];
      assertNotAborted(signal);
      if (++callsCount > MAX_TOOL_CALLS) throw new Error('已达到单次工具调用上限，请缩小任务范围。');
      const name = call.function.name;
      const signature = name + '\n' + argumentSignature(call.function.arguments);
      let toolContent;
      const previous = completedCalls.get(sourceCallId);
      if (previous) {
        toolContent = previous.signature === signature ? previous.content : JSON.stringify({ ok: false, error: '调用编号重复且参数发生变化；未重复执行。' });
      } else {
        try {
          if (!allowedTools.includes(name)) throw new Error('该工具未在当前允许列表中，未执行。');
          let parsed;
          try { parsed = JSON.parse(call.function.arguments); } catch { throw new Error('工具参数不是有效 JSON，未执行。'); }
          const args = validateToolArguments(name, parsed);
          await emit({ type: 'tool_start', name, args, callId: call.id });
          assertNotAborted(signal);
          startedCalls.add(call.id);
          const result = await tools[name](args, { signal });
          if (plainObject(result) && result.ok === false) throw new Error(typeof result.error === 'string' ? result.error : '工具报告执行失败。');
          toolContent = serializeToolResult(result ?? { ok: true }, activeConnection.apiKey);
          await emit({ type: 'tool_success', name, args, result: JSON.parse(toolContent), callId: call.id });
        } catch (error) {
          if (isAbort(error, signal)) {
            await emit({ type: 'tool_error', name, text: '操作已取消。', callId: call.id });
            throw abortError();
          }
          const text = normalizedError(error, activeConnection.apiKey);
          toolContent = JSON.stringify({ ok: false, error: text });
          await emit({ type: 'tool_error', name, text, callId: call.id });
        }
        completedCalls.set(sourceCallId, { signature, content: toolContent });
      }
      history.push({ role: 'tool', tool_call_id: call.id, content: toolContent });
      await checkpoint();
    }
  }
  throw new Error('已达到本次 Agent 执行轮数上限；已完成的工具结果保留，请缩小范围后继续。');
  } catch (cause) {
    const error = isAbort(cause, signal) ? abortError() : new Error(normalizedError(cause, activeConnection.apiKey));
    error.messages = recoverableHistory(history, activeConnection.apiKey, startedCalls);
    if (usage) error.usage = sanitize(usage, activeConnection.apiKey);
    throw error;
  }
}
export async function generateImage({ connection, prompt, size = '1024x1024', quality = 'medium', style = '', objectType = '', signal, fetchImpl = fetch }) {
  const activeConnection = validateConnection(connection);
  if (!string(prompt, 10000) || !['1024x1024', '1536x1024', '1024x1536'].includes(size) || !['low', 'medium', 'high'].includes(quality) || !string(style, 100, true) || !string(objectType, 100, true)) throw new Error('请检查生图提示词、尺寸与质量设置。');
  const payload = await postApi('/api/images', { connection: activeConnection, prompt, size, quality, style, objectType }, { signal, fetchImpl });
  const dataImage = typeof payload?.image === 'string' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(payload.image) && payload.image.length < 40 * 1024 * 1024;
  let imageUrl = '';
  if (!dataImage && typeof payload?.imageUrl === 'string') {
    try { const u = new URL(payload.imageUrl); if (u.protocol === 'https:' && !u.username && !u.password) imageUrl = u.href; } catch { /* Fail below. */ }
  }
  if (!dataImage && !imageUrl) throw new Error('生图接口没有返回可用图像，请检查该模型是否支持图像生成。');
  return { ...(dataImage ? { image: payload.image } : { imageUrl }), mimeType: ['image/png', 'image/jpeg', 'image/webp'].includes(payload.mimeType) ? payload.mimeType : 'image/png', ...(typeof payload.revisedPrompt === 'string' ? { revisedPrompt: redactString(payload.revisedPrompt, activeConnection.apiKey).slice(0, 12000) } : {}) };
}
export async function testConnection({ connection, signal, fetchImpl = fetch }) {
  const activeConnection = validateConnection(connection);
  const payload = await postApi('/api/test', { connection: activeConnection }, { signal, fetchImpl });
  if (payload?.ok !== true) throw new Error('连接未通过测试。');
  return { ok: true, model: typeof payload.model === 'string' ? redactString(payload.model, activeConnection.apiKey).slice(0, 200) : activeConnection.model, ...(typeof payload.warning==='string'?{warning:redactString(payload.warning,activeConnection.apiKey).slice(0,400)}:{}) };
}
