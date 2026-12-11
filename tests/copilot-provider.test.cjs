'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CopilotProvider } = require('../app/src/main/assets/rooms/copilot-provider.cjs');
const { ProviderRouter, assertAdapter, ADAPTER_CONTRACT } = require('../app/src/main/assets/rooms/provider-router.cjs');
const registry = require('../app/src/main/assets/rooms/provider-registry.cjs');

function options(extra = {}) {
  return { root: '/tmp/mobile-codex-copilot-test', host: async () => ({}), emit: () => {}, ...extra };
}

test('Copilot ACP source adapter satisfies its contract but is not registered as available', () => {
  const descriptor = registry.find('copilot');
  const provider = new CopilotProvider(options());
  assertAdapter(provider, 'copilot');
  assert.deepEqual(ADAPTER_CONTRACT.every(method => typeof provider[method] === 'function'), true);
  assert.equal(descriptor.adapter, null);
  assert.equal(descriptor.status, 'unavailable');
  assert.equal(descriptor.enabledByDefault, false);
  assert.equal(descriptor.verifiedFreeOn, null);
  assert.equal(registry.isEnabled(descriptor), false);
  assert.equal(registry.isEnabled(descriptor, { copilot: true }), false);
  assert.equal(provider.cap.models[0].id, 'account-default');
  assert.equal(provider.cap.approval, 'android-approval');
  assert.ok(provider.probe.toString().includes("client.prompt('/usage'"));
});

test('Copilot ACP permissions require Android approval and select a one-time allow option', async () => {
  const provider = new CopilotProvider(options());
  const request = {
    toolCall: { title: 'mobile read file' },
    options: [
      { optionId: 'deny', name: 'Reject', kind: 'reject_once' },
      { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
    ],
  };
  let detail = '';
  const turn = { signal: new AbortController().signal, approve: async (title, value) => {
    assert.match(title, /Copilot/); detail = value; return true;
  }};
  assert.equal(await provider.permissionHandler(request, turn), 'allow');
  assert.match(detail, /mobile read file/);
  const persistentOnly = { toolCall: request.toolCall, options: [
    { optionId: 'session', name: 'Allow this session', kind: 'allow_session' },
    { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
  ] };
  let persistentApprovalCalls = 0;
  assert.equal(await provider.permissionHandler(persistentOnly, { ...turn, approve: async () => {
    persistentApprovalCalls++; return true;
  }}), null);
  assert.equal(persistentApprovalCalls, 0, 'persistent ACP grants must never be selected');
  assert.equal(await provider.permissionHandler(request, { ...turn, approve: async () => false }), null);
  assert.equal(await provider.permissionHandler(request, null), null);
  let approvalCalls = 0;
  const rejectOnly = { toolCall: request.toolCall, options: [{ optionId: 'deny', kind: 'reject_once' }] };
  assert.equal(await provider.permissionHandler(rejectOnly, { ...turn, approve: async () => { approvalCalls++; return true; } }), null);
  assert.equal(approvalCalls, 0);
  const mixedOptions = { toolCall: request.toolCall, options: [
    { optionId: 'reject_always', kind: 'reject_always' },
    { optionId: 'allow_always', kind: 'allow_always' },
    { optionId: 'allow_once', kind: 'allow_once' },
    { optionId: 'reject_once', kind: 'reject_once' },
    { optionId: 'reject_session', kind: 'reject_session' },
  ] };
  const mixedDecision = await provider.permissionHandler(mixedOptions, turn);
  assert.equal(mixedDecision, 'allow_once');
  const selected = mixedOptions.options.find(option => option.optionId === mixedDecision);
  assert.equal(selected.kind, 'allow_once');
  assert.ok(!selected.kind.startsWith('reject_'));
  assert.notEqual(selected.kind, 'allow_always');
  const abort = new AbortController(); abort.abort();
  assert.equal(await provider.permissionHandler(request, { ...turn, signal: abort.signal }), null);
});

test('Copilot runtime, service routing, and Android host packaging are wired', () => {
  const root = path.join(__dirname, '../app/src/main');
  const bridge = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  const engine = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/Engine.java'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'assets/rooms/service.cjs'), 'utf8');
  const runtime = fs.readFileSync(path.join(root, 'assets/rooms/provider-runtime.py'), 'utf8');
  const ui = fs.readFileSync(path.join(root, 'assets/web/agents-ui.js'), 'utf8');
  assert.ok(bridge.includes('copilot-provider.cjs'));
  assert.ok(engine.includes('"claude","agy","opencode","copilot"'));
  assert.ok(service.includes("descriptor.id==='copilot'"));
  assert.ok(service.includes("!['opencode','copilot'].includes(id)"));
  assert.ok(service.includes('router.setEnabled(id, p.enabled)'));
  assert.ok(runtime.includes("choices=['claude', 'agy', 'opencode', 'copilot']"));
  assert.ok(ui.includes("{id:'opencode', provider:'opencode'"));
  assert.ok(!ui.includes("{id:'copilot', provider:'copilot'"));
});

test('Copilot ACP allowlist exactly covers Android MCP tools and excludes native tools', () => {
  const root = path.join(__dirname, '../app/src/main');
  const runtime = fs.readFileSync(path.join(root, 'assets/rooms/provider-runtime.py'), 'utf8');
  const tools = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/core/ToolCatalog.java'), 'utf8');
  const phone = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/core/PhoneToolCatalog.java'), 'utf8');
  const names = [...new Set((tools + '\n' + phone).match(/tool\("(mobile_[a-z0-9_]+)"/g) || [])]
    .map(value => value.match(/"(mobile_[a-z0-9_]+)"/)[1]);
  assert.ok(names.length >= 13);
  for (const name of names) assert.ok(runtime.includes("'mobile-" + name + "'"), 'Missing ACP allowlist tool: ' + name);
  for (const native of ['bash', 'powershell', 'view', 'edit', 'create', 'shell', 'read', 'write'])
    assert.equal(runtime.includes("'" + native + "'"), false, 'Native Copilot tool must not be allowlisted: ' + native);
  assert.ok(runtime.includes("'COPILOT_AUTO_UPDATE': 'false'"));
});

test('Copilot remains unavailable until Free-only billing protection is enforceable', async () => {
  const created = [];
  const router = new ProviderRouter({ create: descriptor => {
    created.push(descriptor.id);
    if (descriptor.id === 'copilot') return new CopilotProvider(options());
    return {
      check: async () => ({}), run: async () => ({}), validate: async () => {},
      end: async () => {}, setupStart: async () => ({}), setupInput: async () => ({}),
      setupStop: async () => ({}), dispose: async () => {},
    };
  }});
  assert.equal(created.includes('copilot'), false);
  await assert.rejects(router.setEnabled('copilot', true), { code: 'provider-opt-in-not-allowed' });
  assert.throws(() => router.resolve('copilot'), { code: 'provider-disabled' });
});
