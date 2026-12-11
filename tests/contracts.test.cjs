'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AGENT_CONTRACT_VERSION, MODEL_BACKEND_CONTRACT_VERSION, AGENT_ADAPTER_METHODS,
  ContractError, assertAgentAdapter, normalizeAgentCapabilities,
  normalizeModelDescriptor, assertApprovalDecision,
} = require('../app/src/main/assets/rooms/contracts.cjs');
const { assertAdapter, ADAPTER_CONTRACT } = require('../app/src/main/assets/rooms/provider-router.cjs');

test('agent and model contracts are explicitly versioned', () => {
  assert.equal(AGENT_CONTRACT_VERSION, 1);
  assert.equal(MODEL_BACKEND_CONTRACT_VERSION, 1);
  assert.deepEqual(ADAPTER_CONTRACT, AGENT_ADAPTER_METHODS);
});

test('agent adapters must implement the complete lifecycle contract and match registry identity', () => {
  const adapter = Object.fromEntries(AGENT_ADAPTER_METHODS.map(method => [method, async () => true]));
  adapter.id = 'example';
  assert.equal(assertAgentAdapter(adapter, 'example'), adapter);
  assert.equal(assertAdapter(adapter, 'example'), adapter);
  assert.throws(() => assertAgentAdapter({}, 'example'), { code: 'agent-adapter-invalid' });
  assert.throws(() => assertAgentAdapter({ ...adapter, id: 'other' }, 'example'), { code: 'agent-adapter-id-mismatch' });
});

test('agent capability normalization restricts states, modes and approval modes', () => {
  const value = normalizeAgentCapabilities({
    id: 'model-api', name: 'Model API', state: 'ready', modes: ['chat', 'root', 'chat'],
    approvalModes: ['ask', 'allow-all', 'unknown'], models: new Array(1200).fill({ id: 'm' }),
  });
  assert.equal(value.contractVersion, AGENT_CONTRACT_VERSION);
  assert.deepEqual(value.modes, ['chat']);
  assert.deepEqual(value.approvalModes, ['ask', 'allow-all']);
  assert.equal(value.models.length, 1000);
  assert.throws(() => normalizeAgentCapabilities({ id: 'bad', state: 'connected' }), { code: 'agent-state-invalid' });
});

test('capability sanitizer ignores accessors, cycles and unsupported object prototypes', () => {
  let getterCalls = 0;
  const nested = { label: 'public' };
  nested.self = nested;
  nested.createdAt = new Date(0);
  Object.defineProperty(nested, 'hidden', {
    enumerable: true,
    get() { getterCalls++; return 'ACCESSOR_SECRET'; },
  });
  const models = [];
  models.length = 1;
  Object.defineProperty(models, '0', {
    enumerable: true,
    get() { getterCalls++; return { id: 'unsafe', apiKey: 'ARRAY_ACCESSOR_SECRET' }; },
  });
  const cap = normalizeAgentCapabilities({
    id: 'opencode', name: 'OpenCode', state: 'ready',
    metadata: nested, models,
  });
  assert.equal(getterCalls, 0);
  assert.deepEqual(cap.metadata, { label: 'public' });
  assert.deepEqual(cap.models, []);
  assert.equal(JSON.stringify(cap).includes('ACCESSOR_SECRET'), false);
});

test('capability normalization removes credential fields recursively before public serialization', () => {
  const value = normalizeAgentCapabilities({
    id: 'model-api', name: 'Model API', state: 'ready', modes: ['chat'],
    apiKey: 'TOP_LEVEL_API_KEY_SECRET',
    accessToken: 'TOP_LEVEL_ACCESS_TOKEN_SECRET',
    client_secret: 'TOP_LEVEL_CLIENT_SECRET',
    profileId: 'profile-safe', auth: 'signed_in',
    reason: 'Provider replied with Authorization: Bearer abcdefghijklmnop123',
    metadata: {
      authorization: 'Bearer nestedauthorizationsecret',
      session: { refreshToken: 'NESTED_REFRESH_TOKEN_SECRET', note: 'github_pat_11ABCDEFG0123456789_abcdefghijklmnop' },
      description: 'Safe capability metadata',
    },
    models: [{
      id: 'openrouter::provider/model', label: 'Safe model label',
      profileId: 'profile-safe', backendId: 'openrouter',
      apiKey: 'MODEL_API_KEY_SECRET',
      metadata: { credential: 'MODEL_CREDENTIAL_SECRET', note: 'gsk_abcdefghijklmnopqrstuvwxyz0123' },
    }],
  });
  const serialized = JSON.stringify(value);
  for (const secret of [
    'TOP_LEVEL_API_KEY_SECRET', 'TOP_LEVEL_ACCESS_TOKEN_SECRET', 'TOP_LEVEL_CLIENT_SECRET',
    'nestedauthorizationsecret', 'NESTED_REFRESH_TOKEN_SECRET',
    'github_pat_11ABCDEFG0123456789_abcdefghijklmnop',
    'MODEL_API_KEY_SECRET', 'MODEL_CREDENTIAL_SECRET', 'gsk_abcdefghijklmnopqrstuvwxyz0123',
    'abcdefghijklmnop123',
  ]) assert.equal(serialized.includes(secret), false, secret + ' must not cross the capability boundary');
  assert.equal(value.profileId, 'profile-safe');
  assert.equal(value.auth, 'signed_in');
  assert.equal(value.models[0].label, 'Safe model label');
  assert.equal(value.models[0].profileId, 'profile-safe');
  assert.equal(value.models[0].backendId, 'openrouter');
  assert.equal(value.reason, 'Provider replied with Authorization: Bearer [REDACTED]');
});

test('model descriptors preserve unknown entitlements and reject invalid model IDs', () => {
  const model = normalizeModelDescriptor({
    id: 'openrouter::provider/model', name: 'Model', contextWindow: 32000,
    pricing: { prompt: '0.000001', completion: '0.000002' }, freeStatus: 'unknown',
    toolCalling: null, streaming: null, source: 'openrouter', checkedAt: 1,
  });
  assert.equal(model.contractVersion, MODEL_BACKEND_CONTRACT_VERSION);
  assert.equal(model.freeStatus, 'unknown');
  assert.equal(model.contextWindow, 32000);
  assert.equal(normalizeModelDescriptor({ id: '../bad model' }), null);
});

test('model descriptor normalization strips credentials from metadata without losing public pricing', () => {
  const value = normalizeModelDescriptor({
    id: 'openrouter::provider/model', name: 'Model', contextWindow: 32000,
    pricing: { prompt: '0.000001', completion: '0.000002' }, freeStatus: 'unknown',
    profileId: 'profile-safe', backendId: 'openrouter',
    apiKey: 'MODEL_DESCRIPTOR_API_KEY_SECRET',
    metadata: { privateKey: 'PRIVATE_KEY_SECRET', description: 'Bearer zyxwvutsrqponmlk987' },
  });
  const serialized = JSON.stringify(value);
  assert.equal(serialized.includes('MODEL_DESCRIPTOR_API_KEY_SECRET'), false);
  assert.equal(serialized.includes('PRIVATE_KEY_SECRET'), false);
  assert.equal(serialized.includes('zyxwvutsrqponmlk987'), false);
  assert.equal(value.profileId, 'profile-safe');
  assert.equal(value.backendId, 'openrouter');
  assert.deepEqual(value.pricing, { prompt: '0.000001', completion: '0.000002' });
  assert.equal(value.metadata.description, 'Bearer [REDACTED]');
});

test('permission decisions must be explicit booleans', () => {
  assert.equal(assertApprovalDecision(true), true);
  assert.equal(assertApprovalDecision(false), false);
  assert.throws(() => assertApprovalDecision('allow'), { code: 'approval-decision-invalid' });
});

test('contracts module is packaged with the Android runtime', () => {
  const fs = require('node:fs'), path = require('node:path');
  const bridge = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  assert.ok(bridge.includes('"contracts.cjs"'));
});
