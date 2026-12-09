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
  let created = 0, disposed = 0;
  const router = new ProviderRouter({create: descriptor => {
    assert.equal(descriptor.id, 'opencode');
    created++;
    return {
      cap: {id:'opencode', name:'OpenCode'},
      check: async () => ({}),
      run: async () => ({}),
      validate: async () => {},
      end: async () => {},
      setupStart: async () => ({}),
      setupInput: async () => ({}),
      setupStop: async () => ({}),
      dispose: async () => { disposed++; },
    };
  }});
  assert.equal(router.describe().find(p => p.id === 'opencode').enabled, false);
  assert.throws(() => router.resolve('opencode'), /현재 사용할 수 없습니다/);
  const enabled = await router.setEnabled('opencode', true);
  assert.equal(enabled.enabled, true);
  assert.equal(created, 1);
  assert.equal(router.resolve('opencode').cap.name, 'OpenCode');
  const disabled = await router.setEnabled('opencode', false);
  assert.equal(disabled.enabled, false);
  assert.equal(disposed, 1);
  assert.throws(() => router.resolve('opencode'), /현재 사용할 수 없습니다/);
});
