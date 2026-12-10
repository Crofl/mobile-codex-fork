'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ModelApiProvider } = require('../app/src/main/assets/rooms/model-api-provider.cjs');
const { assertAdapter, ADAPTER_CONTRACT } = require('../app/src/main/assets/rooms/provider-router.cjs');
const registry = require('../app/src/main/assets/rooms/provider-registry.cjs');

function fakeManager(profiles = [{ id: 'gr1', backendId: 'groq', label: 'Groq personal' }]) {
  const calls = [];
  return {
    calls,
    async listProfiles() { return profiles; },
    async listModels(id) { return [{ id: 'llama-3.3-70b', name: 'Llama 3.3 70B', contextWindow: 8192 }]; },
    async chat(profileId, modelId, messages, options) {
      calls.push({ profileId, modelId, messages, options });
      options.onDelta?.('answer');
      return { text: 'answer' };
    },
  };
}

test('Model API is a separate experimental agent with no default activation', () => {
  const descriptor = registry.find('model-api');
  const provider = new ModelApiProvider({ manager: fakeManager() });
  assertAdapter(provider, 'model-api');
  assert.deepEqual(ADAPTER_CONTRACT.every(method => typeof provider[method] === 'function'), true);
  assert.equal(descriptor.adapter, 'model-api');
  assert.equal(descriptor.status, 'experimental');
  assert.equal(descriptor.enabledByDefault, false);
  assert.equal('max' in descriptor.profiles, false);
  assert.equal(provider.cap.resume, false);
  assert.deepEqual(provider.cap.modes, ['chat']);
});

test('Model API catalogs namespace model IDs by profile and exposes only verified catalog fields', async () => {
  const provider = new ModelApiProvider({ manager: fakeManager() });
  const cap = await provider.check({ force: true });
  assert.equal(cap.state, 'ready');
  assert.equal(cap.models[0].id, 'gr1::llama-3.3-70b');
  assert.equal(cap.models[0].profileId, 'gr1');
  assert.equal(cap.models[0].nativeModelId, 'llama-3.3-70b');
  assert.equal(cap.models[0].contextWindow, 8192);
  assert.deepEqual(cap.modes, ['chat']);
});


test('disabled model profiles are omitted from the agent model catalog', async () => {
  const listed = [];
  const manager = {
    async listProfiles() { return [
      { id: 'off', backendId: 'groq', label: 'Disabled', enabled: false },
      { id: 'on', backendId: 'openrouter', label: 'Enabled', enabled: true },
    ]; },
    async listModels(id) { listed.push(id); return [{ id: 'model-1', name: 'Model 1' }]; },
    async chat() { return { text: 'unused' }; },
  };
  const provider = new ModelApiProvider({ manager });
  const cap = await provider.check({ force: true });
  assert.deepEqual(listed, ['on']);
  assert.deepEqual(cap.models.map(model => model.profileId), ['on']);
});


test('all-disabled model profiles are not misreported as signed out', async () => {
  const manager = {
    async listProfiles() { return [{ id: 'off', backendId: 'groq', label: 'Disabled', enabled: false }]; },
    async listModels() { throw new Error('must not query disabled profile'); },
    async chat() { throw new Error('unused'); },
  };
  const provider = new ModelApiProvider({ manager });
  const cap = await provider.check({ force: true });
  assert.equal(cap.state, 'unverified');
  assert.equal(cap.auth, 'signed_in');
  assert.match(cap.reason, /All model backend profiles are disabled/);
  assert.deepEqual(cap.models, []);
});

test('Model API chat turns require explicit cost/privacy approval and stream deltas', async () => {
  const manager = fakeManager();
  const provider = new ModelApiProvider({ manager });
  await provider.check({ force: true });
  const events = [], approvals = [];
  const input = {
    room: { id: 'room1', mode: 'chat' }, member: { id: 'member1', model: 'gr1::llama-3.3-70b' },
    prompt: 'hello', signal: new AbortController().signal,
    approve: async (title, detail) => { approvals.push({ title, detail }); return true; },
    event: event => events.push(event),
  };
  const result = await provider.run(input);
  assert.equal(result.text, 'answer');
  assert.equal(result.sessionId, 'api-room1-member1');
  assert.equal(approvals.length, 1);
  assert.match(approvals[0].title, /Groq personal/);
  assert.match(approvals[0].detail, /may charge/);
  assert.match(approvals[0].detail, /hello/);
  assert.equal(manager.calls[0].profileId, 'gr1');
  assert.equal(manager.calls[0].modelId, 'llama-3.3-70b');
  assert.deepEqual(events.map(event => event.kind), ['delta', 'session']);
});

test('Model API never runs without approval or in project read/write modes', async () => {
  const provider = new ModelApiProvider({ manager: fakeManager() });
  await provider.check({ force: true });
  const base = {
    room: { id: 'room1', mode: 'chat' }, member: { id: 'member1', model: 'gr1::llama-3.3-70b' },
    prompt: 'hello', signal: new AbortController().signal, event: () => {},
  };
  await assert.rejects(provider.run({ ...base, approve: async () => false }), /not approved/);
  await assert.rejects(provider.run({ ...base, room: { ...base.room, mode: 'write' }, approve: async () => true }), /chat mode only/);
  await assert.rejects(provider.run({ ...base, approve: undefined }), /not approved/);
});

test('Model API retains bounded conversation history but cannot resume after process restart', async () => {
  const manager = fakeManager();
  const provider = new ModelApiProvider({ manager });
  await provider.check({ force: true });
  const run = async prompt => provider.run({
    room: { id: 'room2', mode: 'chat' }, member: { id: 'member2', model: 'gr1::llama-3.3-70b' },
    prompt, signal: new AbortController().signal, approve: async () => true, event: () => {},
  });
  await run('first');
  await run('second');
  assert.deepEqual(manager.calls[1].messages.map(message => message.content), ['first', 'answer', 'second']);
  assert.equal(provider.cap.resume, false);
});

test('Model API prompts the user to configure a profile when no backend is present', async () => {
  const provider = new ModelApiProvider({ manager: fakeManager([]) });
  const cap = await provider.check();
  assert.equal(cap.state, 'login_required');
  assert.match(cap.reason, /Settings → Models/);
});

test('Model API adapter and backend modules are packaged and connected to the service', () => {
  const root = path.join(__dirname, '../app/src/main');
  const bridge = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'assets/rooms/service.cjs'), 'utf8');
  const ui = fs.readFileSync(path.join(root, 'assets/web/agents-ui.js'), 'utf8');
  const group = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/AgentGroup.java'), 'utf8');
  assert.ok(group.includes('{"model-api", "model-api", "Model API"}'));
  assert.ok(bridge.includes('"model-api-provider.cjs"'));
  assert.ok(service.includes("descriptor.adapter==='model-api'"));
  assert.ok(service.includes("router.setEnabled('model-api', true)"));
  assert.ok(ui.includes("{id:'model-api', provider:'model-api'"));
});
