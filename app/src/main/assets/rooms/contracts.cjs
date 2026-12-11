'use strict';

const AGENT_CONTRACT_VERSION = 1;
const MODEL_BACKEND_CONTRACT_VERSION = 1;
const AGENT_ADAPTER_METHODS = Object.freeze([
  'check', 'run', 'validate', 'end', 'setupStart', 'setupInput', 'setupStop', 'dispose',
]);
const AGENT_STATES = new Set(['unchecked', 'install_required', 'login_required', 'unverified', 'ready', 'error', 'unavailable', 'unsupported']);
const AGENT_STATE_ALIASES = Object.freeze({ missing: 'install_required' });
const MODEL_FREE_STATES = new Set(['unknown', 'free', 'paid']);
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/;

class ContractError extends Error {
  constructor(code, message) { super(message); this.name = 'ContractError'; this.code = code; }
}

function assertAgentAdapter(adapter, id) {
  if (!adapter || typeof adapter !== 'object') throw new ContractError('agent-adapter-invalid', id + ': adapter is missing');
  const missing = AGENT_ADAPTER_METHODS.filter(method => typeof adapter[method] !== 'function');
  if (missing.length) throw new ContractError('agent-adapter-invalid', id + ': adapter lacks ' + missing.join(', '));
  if (adapter.id && adapter.id !== id) throw new ContractError('agent-adapter-id-mismatch', id + ': adapter ID does not match its registry entry');
  return adapter;
}

function normalizeAgentCapabilities(value) {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(value.id))
    throw new ContractError('agent-capability-invalid', 'Agent capability record has no valid provider ID.');
  const state = AGENT_STATE_ALIASES[value.state] || value.state;
  if (!AGENT_STATES.has(state)) throw new ContractError('agent-state-invalid', 'Agent capability state is not recognized.');
  const modes = Array.isArray(value.modes) ? [...new Set(value.modes.filter(mode => ['chat', 'read', 'write'].includes(mode)))] : ['chat', 'read', 'write'];
  const approvalModes = Array.isArray(value.approvalModes)
    ? [...new Set(value.approvalModes.filter(mode => ['ask', 'allow-all', 'auto-review'].includes(mode)))]
    : ['ask', 'allow-all'];
  return {
    ...value,
    state,
    contractVersion: AGENT_CONTRACT_VERSION,
    name: String(value.name || value.id).slice(0, 100),
    models: Array.isArray(value.models) ? value.models.slice(0, 1000) : [],
    modes,
    approvalModes,
    resume: value.resume === true,
    streaming: value.streaming !== false,
    usageAvailable: value.usageAvailable === true,
  };
}

function normalizeModelDescriptor(value) {
  if (!value || typeof value !== 'object') return null;
  const id = String(value.id || '');
  if (!MODEL_ID.test(id)) return null;
  const name = String(value.name || id).slice(0, 160);
  const contextWindow = Number.isSafeInteger(value.contextWindow) && value.contextWindow > 0 ? value.contextWindow : null;
  const outputLimit = Number.isSafeInteger(value.outputLimit) && value.outputLimit > 0 ? value.outputLimit : null;
  const modalities = Array.isArray(value.modalities)
    ? [...new Set(value.modalities.filter(item => typeof item === 'string').map(item => item.slice(0, 32)))].slice(0, 12)
    : null;
  const pricing = value.pricing && typeof value.pricing === 'object'
    ? { prompt: value.pricing.prompt ?? null, completion: value.pricing.completion ?? null }
    : null;
  const freeStatus = MODEL_FREE_STATES.has(value.freeStatus) ? value.freeStatus : 'unknown';
  return {
    ...value,
    contractVersion: MODEL_BACKEND_CONTRACT_VERSION,
    id, name, contextWindow, outputLimit, modalities, pricing, freeStatus,
    toolCalling: typeof value.toolCalling === 'boolean' ? value.toolCalling : null,
    streaming: typeof value.streaming === 'boolean' ? value.streaming : null,
  };
}

function assertApprovalDecision(value) {
  if (typeof value !== 'boolean') throw new ContractError('approval-decision-invalid', 'Permission decisions must be explicit booleans.');
  return value;
}

module.exports = {
  AGENT_CONTRACT_VERSION, MODEL_BACKEND_CONTRACT_VERSION, AGENT_ADAPTER_METHODS,
  ContractError, assertAgentAdapter, normalizeAgentCapabilities, normalizeModelDescriptor,
  assertApprovalDecision,
};
