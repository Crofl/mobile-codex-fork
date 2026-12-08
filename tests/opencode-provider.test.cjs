'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenCodeProvider } = require('../app/src/main/assets/rooms/opencode-provider.cjs');
const { assertAdapter, ADAPTER_CONTRACT } = require('../app/src/main/assets/rooms/provider-router.cjs');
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
  for (const file of ['opencode-provider.cjs', 'opencode-acp.cjs', 'acp-client.cjs', 'acp-transport.cjs']) {
    assert.ok(bridge.includes('"' + file + '"'), 'AgentBridge must copy ' + file into its private runtime directory');
  }
});
