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
