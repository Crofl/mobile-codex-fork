'use strict';

const { redact } = require('./redact.cjs');

const AGENT_CONTRACT_VERSION = 1;
const MODEL_BACKEND_CONTRACT_VERSION = 1;
const AGENT_ADAPTER_METHODS = Object.freeze([
  'check', 'run', 'validate', 'end', 'setupStart', 'setupInput', 'setupStop', 'dispose',
]);
const AGENT_STATES = new Set(['unchecked', 'install_required', 'login_required', 'unverified', 'ready', 'error', 'unavailable', 'unsupported']);
const AGENT_STATE_ALIASES = Object.freeze({ missing: 'install_required' });
const MODEL_FREE_STATES = new Set(['unknown', 'free', 'paid']);
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/;
const SECRET_FIELD = /token|secret|password|api[_-]?key|credential|cookie|authorization|private[_-]?key/i;
const MAX_PUBLIC_DEPTH = 8;
const MAX_PUBLIC_STRING = 4096;
const MAX_PUBLIC_ARRAY = 1000;
const MAX_PUBLIC_KEYS = 100;


class ContractError extends Error {
  constructor(code, message) { super(message); this.name = 'ContractError'; this.code = code; }
}

/**
 * Copy provider-controlled metadata into a bounded public shape before it reaches Android/UI.
 * Credential-shaped fields are removed recursively; known token formats in free text are
 * redacted. Only plain data objects are copied, so prototypes, accessors and executable values
 * are never carried across the contract boundary.
 */
function sanitizePublicValue(value, ancestors = new Set(), depth = 0) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return redact(value.slice(0, MAX_PUBLIC_STRING));
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth >= MAX_PUBLIC_DEPTH || ancestors.has(value)) return undefined;

  const isArray = Array.isArray(value);
  const prototype = isArray ? Array.prototype : Object.getPrototypeOf(value);
  if (!isArray && prototype !== Object.prototype && prototype !== null) return undefined;

  ancestors.add(value);
  try {
    if (isArray) {
      const result = [];
      const length = Math.min(value.length, MAX_PUBLIC_ARRAY);
      for (let index = 0; index < length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
        const safe = sanitizePublicValue(descriptor.value, ancestors, depth + 1);
        if (safe !== undefined) result.push(safe);
      }
      return result;
    }

    const result = {};
    for (const key of Object.keys(value).slice(0, MAX_PUBLIC_KEYS)) {
      if (SECRET_FIELD.test(key) || key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      const safe = sanitizePublicValue(descriptor.value, ancestors, depth + 1);
      if (safe !== undefined) result[key] = safe;
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

function assertAgentAdapter(adapter, id) {
  if (!adapter || typeof adapter !== 'object') throw new ContractError('agent-adapter-invalid', id + ': adapter is missing');
  const missing = AGENT_ADAPTER_METHODS.filter(method => typeof adapter[method] !== 'function');
  if (missing.length) throw new ContractError('agent-adapter-invalid', id + ': adapter lacks ' + missing.join(', '));
  if (adapter.id && adapter.id !== id) throw new ContractError('agent-adapter-id-mismatch', id + ': adapter ID does not match its registry entry');
  return adapter;
}

function normalizeAgentCapabilities(value) {
  const safe = sanitizePublicValue(value);
  if (!safe || typeof safe !== 'object' || Array.isArray(safe) ||
      typeof safe.id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(safe.id))
    throw new ContractError('agent-capability-invalid', 'Agent capability record has no valid provider ID.');
  const state = AGENT_STATE_ALIASES[safe.state] || safe.state;
  if (!AGENT_STATES.has(state)) throw new ContractError('agent-state-invalid', 'Agent capability state is not recognized.');
  const modes = Array.isArray(safe.modes) ? [...new Set(safe.modes.filter(mode => ['chat', 'read', 'write'].includes(mode)))] : ['chat', 'read', 'write'];
  const approvalModes = Array.isArray(safe.approvalModes)
    ? [...new Set(safe.approvalModes.filter(mode => ['ask', 'allow-all', 'auto-review'].includes(mode)))]
    : ['ask', 'allow-all'];
  return {
    ...safe,
    state,
    contractVersion: AGENT_CONTRACT_VERSION,
    name: String(safe.name || safe.id).slice(0, 100),
    models: Array.isArray(safe.models) ? safe.models.slice(0, MAX_PUBLIC_ARRAY) : [],
    modes,
    approvalModes,
    resume: safe.resume === true,
    streaming: safe.streaming !== false,
    usageAvailable: safe.usageAvailable === true,
  };
}

function normalizeModelDescriptor(value) {
  const safe = sanitizePublicValue(value);
  if (!safe || typeof safe !== 'object' || Array.isArray(safe)) return null;
  const id = String(safe.id || '');
  if (!MODEL_ID.test(id)) return null;
  const name = String(safe.name || id).slice(0, 160);
  const contextWindow = Number.isSafeInteger(safe.contextWindow) && safe.contextWindow > 0 ? safe.contextWindow : null;
  const outputLimit = Number.isSafeInteger(safe.outputLimit) && safe.outputLimit > 0 ? safe.outputLimit : null;
  const modalities = Array.isArray(safe.modalities)
    ? [...new Set(safe.modalities.filter(item => typeof item === 'string').map(item => item.slice(0, 32)))].slice(0, 12)
    : null;
  const pricing = safe.pricing && typeof safe.pricing === 'object'
    ? { prompt: safe.pricing.prompt ?? null, completion: safe.pricing.completion ?? null }
    : null;
  const freeStatus = MODEL_FREE_STATES.has(safe.freeStatus) ? safe.freeStatus : 'unknown';
  return {
    ...safe,
    contractVersion: MODEL_BACKEND_CONTRACT_VERSION,
    id, name, contextWindow, outputLimit, modalities, pricing, freeStatus,
    toolCalling: typeof safe.toolCalling === 'boolean' ? safe.toolCalling : null,
    streaming: typeof safe.streaming === 'boolean' ? safe.streaming : null,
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
