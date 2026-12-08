'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ProviderRouter,ProviderError,ADAPTER_CONTRACT}=require('../app/src/main/assets/rooms/provider-router.cjs');
const registry=require('../app/src/main/assets/rooms/provider-registry.cjs');

// A test-only provider that implements the whole contract, to prove the flow is provider-neutral.
function dummyAdapter(id,{fail=false}={}){
  const calls=[];
  const adapter={id,calls,cap:{id,state:'ready'},
    check:async()=>adapter.cap,
    validate:async member=>{calls.push(['validate',member.model]);if(!member.model)throw new Error('model required');},
    run:async({prompt})=>{calls.push(['run',prompt]);if(fail)throw new Error('dummy failure');return {text:'echo: '+prompt,sessionId:'s-'+id};},
    end:async()=>true,setupStart:async()=>({ok:true}),setupInput:async()=>({ok:true}),setupStop:async()=>({ok:true}),
    dispose:async()=>{calls.push(['dispose']);}};
  return adapter;
}
// A default-enabled dummy must satisfy the same rule as a real provider: verified-free with a date and docs.
const descriptor=(patch={})=>{
  const d={id:'dummy',displayName:'Dummy',adapter:'cli',executable:null,status:'experimental',enabledByDefault:false,legacy:false,
    profiles:{max:1,supported:false},capabilities:{approvalModes:['ask']},docs:null,verifiedFreeOn:null,...patch};
  if(d.enabledByDefault&&!patch.status)Object.assign(d,{status:'verified-free',verifiedFreeOn:'2026-12-01',docs:'https://example.org/dummy'});
  return d;
};

test('a dummy provider runs end to end through the shared contract, with no provider-specific code',async()=>{
  const list=[descriptor({enabledByDefault:true})];
  const router=new ProviderRouter({registry:list,create:d=>dummyAdapter(d.id)});
  const adapter=router.resolve('dummy');
  await adapter.validate({model:'m1'});
  const result=await adapter.run({prompt:'hello'});
  assert.deepEqual(result,{text:'echo: hello',sessionId:'s-dummy'});
  await router.disposeAll();
  assert.deepEqual(adapter.calls.at(-1),['dispose']);
});

test('the adapter contract lists every method the flow depends on',()=>{
  for(const name of ['check','run','validate','end','setupStart','setupInput','setupStop','dispose'])
    assert.ok(ADAPTER_CONTRACT.includes(name),name);
});

test('an adapter missing a contract method is rejected at startup',()=>{
  const broken=dummyAdapter('dummy');delete broken.run;
  assert.throws(()=>new ProviderRouter({registry:[descriptor({enabledByDefault:true})],create:()=>broken}),
    err=>err instanceof ProviderError&&err.code==='adapter-invalid'&&/run/.test(err.message));
});

test('disabled and planned providers never get an adapter instance',()=>{
  const created=[];
  const list=[descriptor({id:'on-one',enabledByDefault:true}),descriptor({id:'off-two',enabledByDefault:false}),
    descriptor({id:'plan-three',status:'planned',adapter:null})];
  const router=new ProviderRouter({registry:list,create:d=>{created.push(d.id);return dummyAdapter(d.id);}});
  assert.deepEqual(created,['on-one']);
  assert.throws(()=>router.resolve('off-two'),err=>err.code==='provider-disabled');
  assert.throws(()=>router.resolve('plan-three'),err=>err.code==='provider-disabled');
  assert.throws(()=>router.resolve('nope'),err=>err.code==='provider-unknown');
});

test('a feature flag enables a non-default provider only for the flagged router',()=>{
  const list=[descriptor({id:'beta-one',status:'experimental',enabledByDefault:false})];
  const off=new ProviderRouter({registry:list,create:d=>dummyAdapter(d.id)});
  assert.throws(()=>off.resolve('beta-one'),err=>err.code==='provider-disabled');
  // Experimental but not legacy: flags may still turn it on for testing.
  const on=new ProviderRouter({registry:list,flags:{'beta-one':true},create:d=>dummyAdapter(d.id)});
  assert.equal(on.resolve('beta-one').id,'beta-one');
});

test('one provider failing does not stop another provider from running',async()=>{
  const list=[descriptor({id:'bad-one',enabledByDefault:true}),descriptor({id:'good-two',enabledByDefault:true})];
  const router=new ProviderRouter({registry:list,create:d=>dummyAdapter(d.id,{fail:d.id==='bad-one'})});
  await assert.rejects(router.resolve('bad-one').run({prompt:'x'}),/dummy failure/);
  assert.deepEqual(await router.resolve('good-two').run({prompt:'y'}),{text:'echo: y',sessionId:'s-good-two'});
});

test('an invalid registry stops the router before any adapter is created',()=>{
  let created=0;
  assert.throws(()=>new ProviderRouter({registry:[descriptor({id:'bad-one',apiKey:'x',enabledByDefault:true})],create:()=>{created++;return dummyAdapter('x');}}),
    err=>err.code==='registry-invalid');
  assert.equal(created,0);
});

test('describe reports every registered provider without internal notes',()=>{
  const router=new ProviderRouter({create:d=>dummyAdapter(d.id)});
  const rows=router.describe();
  assert.equal(rows.length,registry.PROVIDERS.length);
  assert.ok(rows.every(row=>!('note' in row)));
  assert.equal(rows.find(row=>row.id==='qwen').enabled,false);
  assert.equal(rows.find(row=>row.id==='claude').enabled,true);
});
