import test from 'node:test';
import assert from 'node:assert/strict';
import {createApiConnections,apiConnectionsMarkup} from '../public/api-connections.js';

const chat={baseUrl:'https://api.openai-proxy.org/v1',model:'minimax-m4',apiKey:'test-only-secret'};
const item=(store,id='chat')=>store.snapshot().find(s=>s.id===id);

test('configured credentials are pending until a request succeeds; display never exposes keys',()=>{
  const store=createApiConnections();
  assert.equal(item(store).phase,'unconfigured');
  store.configure('chat',chat);
  assert.equal(item(store).phase,'configured');
  const finish=store.request('chat',chat);
  assert.equal(item(store).phase,'checking');
  finish();
  assert.equal(item(store).phase,'connected');
  assert.equal(item(store).provider,'CloseAI');
  assert.equal(JSON.stringify(store.snapshot()).includes(chat.apiKey),false);
  assert.equal(apiConnectionsMarkup(store.snapshot(),()=>'<svg></svg>').includes(chat.apiKey),false);
});

test('saving a tested draft keeps its result, while changing any credential invalidates it',()=>{
  const store=createApiConnections();
  store.request('chat',chat)();
  assert.equal(item(store).phase,'unconfigured');
  store.configure('chat',chat);
  assert.equal(item(store).phase,'connected');
  store.configure('chat',{...chat,apiKey:'different-secret'});
  assert.equal(item(store).phase,'configured');
});

test('a stale request cannot reconnect a cleared or replaced configuration',()=>{
  const store=createApiConnections();
  store.configure('chat',chat);
  const finish=store.request('chat',chat);
  store.configure('chat',{...chat,model:'replacement'});
  finish();
  assert.equal(item(store).phase,'configured');
  const late=store.request('chat',{...chat,model:'replacement'});
  store.configure('chat',null);
  late();
  assert.equal(item(store).phase,'unconfigured');
  const draft=store.request('chat',chat);
  store.configure('chat',null);
  draft();
  store.configure('chat',chat);
  assert.equal(item(store).phase,'configured');
});

test('services are independent; failures, aborts and page reload have truthful states',()=>{
  const store=createApiConnections();
  store.configure('chat',chat);
  store.request('chat',chat)();
  store.request('chat',chat)('aborted');
  assert.equal(item(store).phase,'connected');
  store.configure('image',{...chat,model:'image-model'});
  store.request('image',{...chat,model:'image-model'})('error');
  assert.equal(item(store,'image').phase,'error');
  assert.equal(item(store).phase,'connected');
  assert.equal(item(store,'model').phase,'unconfigured');
  assert.equal(item(createApiConnections()).phase,'unconfigured');
});

test('untrusted model metadata is escaped and every service has an accessible entry point',()=>{
  const store=createApiConnections();
  store.configure('chat',{...chat,model:'<img src=x onerror=alert(1)>'});
  const html=apiConnectionsMarkup(store.snapshot(),()=>'<svg></svg>');
  assert.equal(html.includes('<img'),false);
  for(const id of ['chat','image','model'])assert.ok(html.includes(`data-service="${id}"`));
  assert.equal((html.match(/aria-label=/g)||[]).length,3);
});
