'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {checkToolCall,classify,READ_TOOLS}=require('../app/src/main/assets/rooms/permission-gate.cjs');

const call=(roomMode,toolName,extra={})=>checkToolCall({roomMode,toolName,providerId:'claude',approvalMode:'ask',nativeAutoReview:false,...extra});

test('chat-only rooms refuse every tool, reads included',()=>{
  for(const name of [...READ_TOOLS,'mobile_write'])
    assert.equal(call('chat',name).code,'chat-room',name);
});

test('read tools run in read and write rooms without approval',()=>{
  for(const mode of ['read','write'])for(const name of READ_TOOLS){
    const r=call(mode,name);assert.equal(r.ok,true,mode+' '+name);assert.equal(r.needsApproval,false);
  }
});

test('mutating tools are refused in read-only rooms',()=>{
  assert.equal(call('read','mobile_write').code,'read-only-room');
  assert.equal(call('read','mobile_delete').code,'read-only-room');
});

test('mutating tools in write rooms require approval',()=>{
  const r=call('write','mobile_write');
  assert.equal(r.ok,true);assert.equal(r.needsApproval,true);
});

test('auto-review is refused unless Claude reports native auto-review in this session',()=>{
  assert.equal(call('write','mobile_write',{approvalMode:'auto-review',nativeAutoReview:false}).code,'auto-review-inactive');
  assert.equal(call('write','mobile_write',{approvalMode:'auto-review',providerId:'agy',nativeAutoReview:true}).code,'auto-review-inactive');
  assert.equal(call('write','mobile_write',{approvalMode:'auto-review',nativeAutoReview:true}).ok,true);
});

test('unknown tool names are treated as mutating, never as reads',()=>{
  assert.equal(classify('mobile_anything_new'),'mutating');
  assert.equal(call('read','shell_exec').code,'read-only-room');
});
