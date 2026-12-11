'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const registry=require('../app/src/main/assets/rooms/provider-registry.cjs');

const base={id:'sample',displayName:'Sample',adapter:null,status:'planned',enabledByDefault:false,legacy:false,
  profiles:{supported:false},capabilities:{approvalModes:['ask']},docs:null,verifiedFreeOn:null};
const with_=patch=>({...base,...patch});

test('built-in registry is valid and keeps the 0.4.8 providers enabled as legacy',()=>{
  assert.deepEqual(registry.validate(),[]);
  assert.deepEqual(registry.enabled().map(p=>p.id),['claude','agy']);
  assert.equal(registry.find('claude').legacy,true);
  assert.equal(registry.find('agy').legacy,true);
});

test('Copilot remains unavailable until billing protection is enforceable while other candidates stay gated',()=>{
  assert.equal(registry.find('copilot').adapter,null);
  assert.equal(registry.find('copilot').status,'unavailable');
  assert.equal(registry.find('copilot').enabledByDefault,false);
  assert.equal(registry.find('model-api').adapter,'model-api');
  assert.equal(registry.find('model-api').enabledByDefault,false);
  for(const id of ['mistral','groq','qwen'])
    assert.equal(registry.find(id).adapter,null,id);
  assert.equal(registry.isEnabled(registry.find('copilot')),false);
  assert.equal(registry.isEnabled(registry.find('copilot'),{copilot:true}),false);
  assert.equal(registry.isEnabled(registry.find('model-api')),false);
  assert.deepEqual(registry.enabled().map(p=>p.id),['claude','agy']);
  for(const id of ['mistral','groq','qwen'])
    assert.equal(registry.isEnabled(registry.find(id),{[id]:true}),false,id);
});

test('a feature flag can turn a legacy provider off without editing the registry',()=>{
  assert.equal(registry.isEnabled(registry.find('claude'),{claude:false}),false);
  assert.deepEqual(registry.enabled({agy:false}).map(p=>p.id),['claude']);
});

test('validation rejects credential-like fields so secrets cannot live in the registry',()=>{
  const problems=registry.validate([with_({id:'x-one',status:'experimental',apiKey:'sk-123'})]);
  assert.ok(problems.some(p=>/credential field "apiKey"/.test(p)),problems.join('\n'));
  assert.ok(registry.validate([with_({id:'x-two',token:'t'})]).length>0);
});

test('only verified-free or legacy experimental providers may be enabled by default',()=>{
  assert.match(registry.validate([with_({id:'x-three',enabledByDefault:true})])[0],/enabled by default/);
  assert.match(registry.validate([with_({id:'x-four',status:'experimental',enabledByDefault:true,legacy:false})])[0],/enabled by default/);
  assert.deepEqual(registry.validate([with_({id:'x-five',status:'verified-free',enabledByDefault:true,verifiedFreeOn:'2026-12-01',docs:'https://example.org/docs'})]),[]);
});

test('verified-free requires a verification date and an official docs link',()=>{
  const problems=registry.validate([with_({id:'x-six',status:'verified-free'})]);
  assert.ok(problems.some(p=>/verifiedFreeOn and docs/.test(p)));
  assert.ok(registry.validate([with_({id:'x-seven',status:'verified-free',verifiedFreeOn:'Dec 1',docs:'https://example.org'})]).some(p=>/YYYY-MM-DD/.test(p)));
});

test('docs must be https and ids must be unique and well formed',()=>{
  assert.ok(registry.validate([with_({id:'x-eight',docs:'http://example.org'})]).some(p=>/https URL/.test(p)));
  assert.ok(registry.validate([with_({id:'Bad Id'})]).some(p=>/id is invalid/.test(p)));
  assert.ok(registry.validate([with_({id:'dup-one'}),with_({id:'dup-one'})]).some(p=>/duplicate/.test(p)));
});

test('a planned provider must not declare an adapter (no code path without verification)',()=>{
  assert.ok(registry.validate([with_({id:'x-nine',adapter:'cli'})]).some(p=>/must not declare an adapter/.test(p)));
});

test('unknown fields are rejected so typos do not silently disable a check',()=>{
  assert.ok(registry.validate([with_({id:'x-ten',statsu:'planned'})]).some(p=>/unknown field "statsu"/.test(p)));
});

test('publicView exposes status and capability data but no internal notes',()=>{
  const view=registry.publicView(registry.find('claude'),{});
  assert.equal(view.id,'claude');assert.equal(view.enabled,true);
  assert.equal('note' in view,false);
  assert.deepEqual(view.capabilities.approvalModes,['ask','allow-all','auto-review']);
});



test('all implemented registered adapters satisfy and normalize the shared capability contract',()=>{
  const { assertAgentAdapter, normalizeAgentCapabilities } = require('../app/src/main/assets/rooms/contracts.cjs');
  const { CliProvider } = require('../app/src/main/assets/rooms/providers.cjs');
  const { OpenCodeProvider } = require('../app/src/main/assets/rooms/opencode-provider.cjs');
  const { CopilotProvider } = require('../app/src/main/assets/rooms/copilot-provider.cjs');
  const { ModelApiProvider } = require('../app/src/main/assets/rooms/model-api-provider.cjs');
  const options={root:'/tmp/provider-contracts',host:async()=>({}),emit:()=>{}};
  const manager={listProfiles:async()=>[],listModels:async()=>[],chat:async()=>({text:''})};
  const adapters={
    claude:new CliProvider('claude',options),
    agy:new CliProvider('agy',options),
    opencode:new OpenCodeProvider(options),
    'model-api':new ModelApiProvider({manager}),
    copilot:new CopilotProvider(options),
  };
  for(const [id,adapter] of Object.entries(adapters)){
    assertAgentAdapter(adapter,id);
    const normalized=normalizeAgentCapabilities(adapter.cap);
    assert.equal(normalized.id,id);
    assert.ok(normalized.contractVersion);
    assert.ok(normalized.approvalModes.length>0,id);
  }
  assert.deepEqual(adapters.claude.cap.approvalModes,['ask','allow-all','auto-review']);
  assert.deepEqual(adapters.agy.cap.approvalModes,['ask','allow-all']);
  assert.deepEqual(adapters.opencode.cap.approvalModes,['ask','allow-all']);
  assert.deepEqual(adapters.copilot.cap.approvalModes,['ask']);
  assert.deepEqual(adapters['model-api'].cap.approvalModes,['ask']);
  for(const adapter of Object.values(adapters)) adapter.dispose?.();
});

test('provider runtime probe states normalize to the shared UI state vocabulary',()=>{
  const { normalizeAgentCapabilities } = require('../app/src/main/assets/rooms/contracts.cjs');
  assert.equal(normalizeAgentCapabilities({id:'opencode',state:'missing'}).state,'install_required');
  assert.equal(normalizeAgentCapabilities({id:'copilot',state:'unavailable'}).state,'unavailable');
  assert.equal(normalizeAgentCapabilities({id:'opencode',state:'unsupported'}).state,'unsupported');
});

test('provider registry never exposes an application-defined profile count cap',()=>{
  for(const provider of registry.PROVIDERS) {
    assert.equal('max' in (provider.profiles||{}),false,provider.id);
    assert.equal('maxProfiles' in registry.publicView(provider,{}),false,provider.id);
  }
});
