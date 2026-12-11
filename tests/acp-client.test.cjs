'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {AcpClient}=require('../app/src/main/assets/rooms/acp-client.cjs');

function harness(options={}) {
  const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();
  const requests=[];
  child.stdin.on('data',chunk=>{for(const line of chunk.toString().trim().split('\n'))if(line){const message=JSON.parse(line);requests.push(message);if(message.method==='session/close')setImmediate(()=>child.stdout.write(JSON.stringify({jsonrpc:'2.0',id:message.id,result:{}})+'\n'));}});
  const client=new AcpClient(child,{protocolVersion:2,...options});
  client.transport.requestTimeoutMs=2000;
  const respond=(method,result)=>{const request=requests.findLast(item=>item.method===method);assert.ok(request,'missing '+method);child.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,result})+'\n');};
  const notify=(method,params)=>child.stdout.write(JSON.stringify({jsonrpc:'2.0',method,params})+'\n');
  return {child,requests,client,respond,notify};
}

test('ACP v2 initializes and creates a session with absolute cwd',async()=>{
  const h=harness();
  const init=h.client.initialize();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.requests[0].method,'initialize');
  assert.equal(h.requests[0].params.protocolVersion,2);
  h.respond('initialize',{protocolVersion:2,capabilities:{session:{resume:{}}}});
  await init;
  const created=h.client.createSession({cwd:'/workspace/project'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.requests.at(-1).params,{cwd:'/workspace/project',mcpServers:[]});
  h.respond('session/new',{sessionId:'session-1'});
  await created;
  assert.equal(h.client.sessionId,'session-1');
  await h.client.dispose();
});

test('ACP prompt streams text and resolves only after accepted prompt and idle state',async()=>{
  const events=[],h=harness({onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s1'});await created;
  const pending=h.client.prompt('hello');await new Promise(resolve=>setImmediate(resolve));
  const request=h.requests.findLast(item=>item.method==='session/prompt');
  h.notify('session/update',{sessionId:'s1',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Hi'}}});
  h.notify('session/update',{sessionId:'s1',update:{sessionUpdate:'state_update',state:'idle',stopReason:'end_turn'}});
  let settled=false;pending.then(()=>settled=true);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
  h.respond('session/prompt',{messageId:'m1'});
  const result=await pending;
  assert.equal(result.sessionId,'s1');assert.equal(result.stopReason,'end_turn');
  assert.ok(events.some(event=>event.kind==='delta'&&event.text==='Hi'));
  assert.ok(request);
  await h.client.dispose();
});

test('ACP permission requests are answered using only a selected advertised option',async()=>{
  const h=harness({onPermission:async()=> 'allow-once'});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s2'});await created;
  h.child.stdout.write(JSON.stringify({jsonrpc:'2.0',id:77,method:'session/request_permission',params:{sessionId:'s2',options:[{optionId:'allow-once',name:'Allow once',kind:'allow_once'}]}})+'\n');
  await new Promise(resolve=>setImmediate(resolve));
  const response=h.requests.findLast(item=>item.id!==undefined&&item.method===undefined);
  assert.equal(response.result.optionId,'allow-once');
  await h.client.dispose();
});

test('ACP cancellation sends session/cancel and stale session updates are ignored',async()=>{
  const events=[],h=harness({onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s3'});await created;
  const abort=new AbortController(),pending=h.client.prompt('work',{signal:abort.signal});await new Promise(resolve=>setImmediate(resolve));h.respond('session/prompt',{messageId:'m3'});
  abort.abort();
  await assert.rejects(pending,/cancelled/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(h.requests.some(item=>item.method==='session/cancel'));
  h.notify('session/update',{sessionId:'old',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'ignored'}}});
  assert.equal(events.some(event=>event.text==='ignored'),false);
  await h.client.dispose();
});


test('ACP abort cancels an unacknowledged prompt and clears its pending transport request',async()=>{
  const h=harness();
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s-cancel'});await created;
  const abort=new AbortController(),pending=h.client.prompt('slow prompt',{signal:abort.signal});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(h.requests.some(item=>item.method==='session/prompt'));
  abort.abort();
  await assert.rejects(pending,/cancelled/);
  assert.ok(h.requests.some(item=>item.method==='session/cancel'));
  assert.equal(h.client.transport.pending.size,0);
  await h.client.dispose();
});

test('ACP v2 whole-message updates are surfaced as text deltas',async()=>{
  const events=[],h=harness({onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s4'});await created;
  h.notify('session/update',{sessionId:'s4',update:{sessionUpdate:'agent_message',messageId:'m1',content:[{type:'text',text:'Whole answer'}]}});
  assert.ok(events.some(event=>event.kind==='delta'&&event.text==='Whole answer'));
  await h.client.dispose();
});

test('ACP v2 idle error state rejects an accepted turn',async()=>{
  const h=harness();
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'s5'});await created;
  const pending=h.client.prompt('fail');await new Promise(resolve=>setImmediate(resolve));
  h.respond('session/prompt',{messageId:'m2'});
  h.notify('session/update',{sessionId:'s5',update:{sessionUpdate:'state_update',state:'idle',stopReason:'error',error:{message:'agent failed'}}});
  await assert.rejects(pending,/agent failed/);
  await h.client.dispose();
});

test('OpenCode V2 ACP endpoint is pinned to ACP v1 and waits for prompt completion',async()=>{
  const events=[],h=harness({protocolVersion:1,clientCapabilities:{auth:{terminal:true}},onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.requests[0].params.protocolVersion,1);
  assert.ok(h.requests[0].params.clientInfo);
  assert.ok(h.requests[0].params.clientCapabilities);
  assert.deepEqual(h.requests[0].params.clientCapabilities,{auth:{terminal:true}});
  assert.equal(Object.hasOwn(h.requests[0].params,'capabilities'),false);
  h.respond('initialize',{protocolVersion:1,agentCapabilities:{loadSession:true,sessionCapabilities:{close:true}},authMethods:[]});
  await init;
  const created=h.client.createSession({cwd:'/workspace/opencode'});
  await new Promise(resolve=>setImmediate(resolve));h.respond('session/new',{sessionId:'v1-session'});await created;
  const pending=h.client.prompt('hello v1');await new Promise(resolve=>setImmediate(resolve));
  h.notify('session/update',{sessionId:'v1-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'V1 reply'}}});
  h.respond('session/prompt',{stopReason:'end_turn'});
  const result=await pending;
  assert.equal(result.stopReason,'end_turn');
  assert.ok(events.some(event=>event.kind==='delta'&&event.text==='V1 reply'));
  await h.client.dispose();
});

test('ACP session/new buffers notifications that arrive before its response',async()=>{
  const events=[],h=harness({onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));h.respond('initialize',{protocolVersion:2,capabilities:{session:{}}});await init;
  const created=h.client.createSession();await new Promise(resolve=>setImmediate(resolve));
  h.notify('session/update',{sessionId:'early-session',update:{sessionUpdate:'agent_message',messageId:'early-message',content:[{type:'text',text:'Early state'}]}});
  h.respond('session/new',{sessionId:'early-session'});await created;
  assert.ok(events.some(event=>event.kind==='delta'&&event.text==='Early state'));
  await h.client.dispose();
});

test('ACP v1 session/load accepts replay updates before its response',async()=>{
  const events=[],h=harness({protocolVersion:1,onEvent:event=>events.push(event)});
  const init=h.client.initialize();await new Promise(resolve=>setImmediate(resolve));
  h.respond('initialize',{protocolVersion:1,agentCapabilities:{loadSession:true,sessionCapabilities:{close:true}},authMethods:[]});await init;
  const resumed=h.client.resumeSession('saved-session',{cwd:'/workspace/project'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.requests.at(-1).method,'session/load');
  h.notify('session/update',{sessionId:'saved-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Replay'}}});
  h.respond('session/load',{});
  await resumed;
  assert.ok(events.some(event=>event.kind==='delta'&&event.text==='Replay'));
  await h.client.dispose();
});

test('ACP v2 client renegotiates v1 capabilities when an OpenCode or Antigravity agent selects v1',async()=>{
  const h=harness();
  const init=h.client.initialize();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.requests[0].params.protocolVersion,2);
  h.respond('initialize',{protocolVersion:1,agentCapabilities:{loadSession:true},authMethods:[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.requests.at(-1).method,'initialize');
  assert.equal(h.requests.at(-1).params.protocolVersion,1);
  assert.ok(h.requests.at(-1).params.clientInfo);
  h.respond('initialize',{protocolVersion:1,agentCapabilities:{loadSession:true,sessionCapabilities:{close:true}},authMethods:[]});
  await init;
  assert.equal(h.client.protocolVersion,1);
  assert.equal(h.client.capabilities.loadSession,true);
  await h.client.dispose();
});


