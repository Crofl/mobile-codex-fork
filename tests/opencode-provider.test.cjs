'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenCodeProvider } = require('../app/src/main/assets/rooms/opencode-provider.cjs');
const { assertAdapter, ADAPTER_CONTRACT } = require('../app/src/main/assets/rooms/provider-router.cjs');
const registry = require('../app/src/main/assets/rooms/provider-registry.cjs');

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
