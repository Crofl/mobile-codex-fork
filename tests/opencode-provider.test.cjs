'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenCodeProvider } = require('../app/src/main/assets/rooms/opencode-provider.cjs');
const { assertAdapter, ADAPTER_CONTRACT, ProviderRouter } = require('../app/src/main/assets/rooms/provider-router.cjs');
const registry = require('../app/src/main/assets/rooms/provider-registry.cjs');
const fs = require('node:fs');
const path = require('node:path');

test('OpenCode provider implements the common adapter contract but remains opt-in', () => {
  const provider = new OpenCodeProvider({ root: '/tmp/mobile-codex-test', host: async () => ({}), emit: () => {} });
  assertAdapter(provider, 'opencode');
  assert.deepEqual(ADAPTER_CONTRACT.every(method => typeof provider[method] === 'function'), true);
  assert.equal(provider.cap.name, 'OpenCode');
  assert.equal(registry.find('opencode').adapter, 'acp');
  assert.equal(registry.find('opencode').status, 'experimental');
  assert.equal(registry.isEnabled(registry.find('opencode')), false);
  assert.equal(registry.isEnabled(registry.find('opencode'), { opencode: true }), true);
});


test('Android runtime copies every OpenCode ACP module required by service.cjs', () => {
  const bridge = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  const required = ['opencode-provider.cjs', 'opencode-acp.cjs', 'acp-client.cjs', 'acp-transport.cjs'];
  assert.ok(required.every(asset => bridge.includes(asset)));
});

test('OpenCode can only be activated by explicit opt-in and is disposed when disabled', async () => {
  const created = [], disposed = [];
  const router = new ProviderRouter({create: descriptor => {
    created.push(descriptor.id);
    return {
      cap: {id:descriptor.id, name:descriptor.displayName},
      check: async () => ({}),
      run: async () => ({}),
      validate: async () => {},
      end: async () => {},
      setupStart: async () => ({}),
      setupInput: async () => ({}),
      setupStop: async () => ({}),
      dispose: async () => { disposed.push(descriptor.id); },
    };
  }});
  assert.ok(created.includes('claude') && created.includes('agy'));
  assert.equal(created.includes('opencode'), false);
  assert.equal(router.describe().find(p => p.id === 'opencode').enabled, false);
  assert.throws(() => router.resolve('opencode'), /현재 사용할 수 없습니다/);
  await assert.rejects(router.setEnabled('claude', true), /실험적 선택 활성화/);
  const enabled = await router.setEnabled('opencode', true);
  assert.equal(enabled.enabled, true);
  assert.equal(created.filter(id => id === 'opencode').length, 1);
  assert.equal(router.resolve('opencode').cap.name, 'OpenCode');
  const disabled = await router.setEnabled('opencode', false);
  assert.equal(disabled.enabled, false);
  assert.ok(disposed.includes('opencode'));
  assert.throws(() => router.resolve('opencode'), /현재 사용할 수 없습니다/);
});


test('OpenCode ACP grants only one-time relay access; Android relay owns mutating approval', async () => {
  const provider = new OpenCodeProvider({ root: '/tmp/mobile-codex-test', host: async () => ({}), emit: () => {} });
  const request = {
    toolCall: { title: 'Write file', rawInput: { path: 'src/main.js' } },
    options: [
      { optionId: 'deny-once', kind: 'reject_once' },
      { optionId: 'allow-once', kind: 'allow_once' },
      { optionId: 'allow-always', kind: 'allow_always' },
    ],
  };
  let approvalCalls = 0;
  const turn = { signal: new AbortController().signal, approve: async () => { approvalCalls++; return true; } };
  assert.equal(await provider.permissionHandler(request, turn), 'allow-once');
  assert.equal(approvalCalls, 0, 'ACP must not open a second Android approval dialog');
  const persistentOnly = { ...request, options: [
    { optionId: 'allow-always', kind: 'allow_always' },
    { optionId: 'reject-always', kind: 'reject_always' },
    { optionId: 'reject-session', kind: 'reject_session' },
  ] };
  assert.equal(await provider.permissionHandler(persistentOnly, turn), null);
  const decision = await provider.permissionHandler({
    ...request, options: [
      { optionId: 'reject-always', kind: 'reject_always' },
      { optionId: 'allow-always', kind: 'allow_always' },
      { optionId: 'allow-once', kind: 'allow_once' },
      { optionId: 'reject-once', kind: 'reject_once' },
    ],
  }, turn);
  assert.equal(decision, 'allow-once');
  assert.ok(!/^reject_/.test(decision));
  assert.notEqual(decision, 'allow-always');
  const aborted = new AbortController(); aborted.abort();
  assert.equal(await provider.permissionHandler(request, { ...turn, signal: aborted.signal }), null);
});

test('Android host exposes ACP launch actions for OpenCode and Copilot', () => {
  const engine = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app/Engine.java'), 'utf8');
  assert.ok(engine.includes('Set<String> actions=Set.of("opencode","copilot").contains(provider)?Set.of("probe","install","login","acp"):Set.of("probe","install","login","run");'));
});
