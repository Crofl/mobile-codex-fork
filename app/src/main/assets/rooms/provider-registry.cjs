'use strict';
// Single source of truth for which agent providers exist and how they may be used.
// Holds configuration only. Never put tokens, keys, account names or auth paths here.
//
// Status meanings (see docs/fork/02-provider-matrix.md):
//   planned       - candidate, no verified agent path yet. Never enabled, no adapter.
//   verified-free - official agent path and free access verified with a date. May be enabled by default.
//   experimental  - implemented, free status not fully verified. Enabled only when flagged on,
//                   except legacy providers that already shipped in 0.4.8 (legacy: true).
//   unavailable   - a candidate that failed verification (e.g. free tier ended). Never enabled.
//   disabled      - turned off by the maintainer. Never enabled, even with a flag.

const STATUSES = Object.freeze(['planned', 'verified-free', 'experimental', 'unavailable', 'disabled']);
const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SECRET_KEY = /token|secret|password|api[_-]?key|credential|cookie/i;
const KNOWN_KEYS = Object.freeze(['id', 'displayName', 'adapter', 'executable', 'status', 'enabledByDefault', 'legacy',
  'profiles', 'capabilities', 'docs', 'verifiedFreeOn', 'note']);

/** Providers known to the app. Adapters are attached by id in provider-router.cjs. */
const PROVIDERS = Object.freeze([
  Object.freeze({
    id: 'claude', displayName: 'Claude Code', adapter: 'cli', executable: 'claude',
    status: 'experimental', enabledByDefault: true, legacy: true,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: true, resume: true, streaming: true, nativeAutoReview: true, usage: false,
      approvalModes: Object.freeze(['ask', 'allow-all', 'auto-review']) }),
    docs: 'https://docs.claude.com/en/docs/claude-code/overview', verifiedFreeOn: null,
    note: 'Shipped in 0.4.8. Free-access verification is still open.',
  }),
  Object.freeze({
    id: 'agy', displayName: 'Antigravity (Gemini)', adapter: 'cli', executable: 'agy',
    status: 'experimental', enabledByDefault: true, legacy: true,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: true, resume: true, streaming: true, nativeAutoReview: false, usage: false,
      approvalModes: Object.freeze(['ask', 'allow-all']) }),
    docs: null, verifiedFreeOn: null,
    note: 'Shipped in 0.4.8. Multi-account use is blocked until the Google terms are verified.',
  }),
  Object.freeze({
    id: 'opencode', displayName: 'OpenCode', adapter: 'acp', executable: 'opencode',
    status: 'experimental', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: true, resume: true, streaming: true, nativeAutoReview: false, usage: false,
      approvalModes: Object.freeze(['ask', 'allow-all']) }),
    docs: 'https://opencode.ai/docs/cli/acp/', verifiedFreeOn: null,
    note: 'ACP adapter implemented but opt-in only until the official ARM64 CLI is verified inside Android PRoot and the mobile permission bridge passes device acceptance.',
  }),
  Object.freeze({
    id: 'copilot', displayName: 'GitHub Copilot', adapter: 'acp', executable: 'copilot',
    status: 'experimental', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: false, resume: true, streaming: true, nativeAutoReview: false, usage: false,
      approvalModes: Object.freeze(['ask']) }),
    docs: 'https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server', verifiedFreeOn: null,
    note: 'Official ACP server integration is in public preview. Android runtime, OAuth storage, and mobile permission bridge require end-to-end verification. Never enable paid overage or hidden paid fallback.',
  }),
  Object.freeze({
    id: 'model-api', displayName: 'Model API', adapter: 'model-api', executable: null,
    status: 'experimental', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 100, supported: true }),
    capabilities: Object.freeze({ modelListing: true, resume: false, streaming: true, nativeAutoReview: false, usage: false,
      approvalModes: Object.freeze(['ask']) }),
    docs: null, verifiedFreeOn: null,
    note: 'Chat-only adapter for explicitly configured API-key and Ollama model profiles. Every turn requires Android approval because provider usage may incur charges. No project tools, quota rotation, or paid fallback.',
  }),
  Object.freeze({
    id: 'mistral', displayName: 'Mistral', adapter: null, executable: null,
    status: 'planned', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: false, resume: false, streaming: false, nativeAutoReview: false, usage: false, approvalModes: Object.freeze(['ask']) }),
    docs: null, verifiedFreeOn: null,
    note: 'Candidate. The free agent path is not verified.',
  }),
  Object.freeze({
    id: 'groq', displayName: 'Groq', adapter: null, executable: null,
    status: 'planned', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: false, resume: false, streaming: false, nativeAutoReview: false, usage: false, approvalModes: Object.freeze(['ask']) }),
    docs: null, verifiedFreeOn: null,
    note: 'An API free tier alone is not an agent CLI. No official agent path is verified.',
  }),
  Object.freeze({
    id: 'qwen', displayName: 'Qwen Code', adapter: null, executable: null,
    status: 'unavailable', enabledByDefault: false, legacy: false,
    profiles: Object.freeze({ max: 1, supported: false }),
    capabilities: Object.freeze({ modelListing: false, resume: false, streaming: false, nativeAutoReview: false, usage: false, approvalModes: Object.freeze(['ask']) }),
    docs: 'https://github.com/QwenLM/qwen-code', verifiedFreeOn: null,
    note: 'No current official free agent entitlement has been verified for this integration; keep disabled.',
  }),
]);

function problemsFor(descriptor, index) {
  const at = 'provider[' + index + ']';
  const problems = [];
  if (!descriptor || typeof descriptor !== 'object') return [at + ' is not an object'];
  for (const key of Object.keys(descriptor)) {
    if (SECRET_KEY.test(key)) problems.push(at + ' must not contain credential field "' + key + '"');
    else if (!KNOWN_KEYS.includes(key)) problems.push(at + ' has unknown field "' + key + '"');
  }
  if (typeof descriptor.id !== 'string' || !ID_PATTERN.test(descriptor.id)) problems.push(at + ' id is invalid');
  const name = descriptor.displayName;
  if (typeof name !== 'string' || !name.trim() || name.length > 40) problems.push(at + ' displayName must be 1-40 characters');
  if (!STATUSES.includes(descriptor.status)) problems.push(at + ' status is invalid');
  if (descriptor.adapter !== null && descriptor.adapter !== undefined && typeof descriptor.adapter !== 'string') problems.push(at + ' adapter must be a string or null');
  if (descriptor.docs !== null && descriptor.docs !== undefined && !/^https:\/\/[^\s]+$/.test(descriptor.docs)) problems.push(at + ' docs must be an https URL or null');
  if (descriptor.verifiedFreeOn != null && !DATE_PATTERN.test(descriptor.verifiedFreeOn)) problems.push(at + ' verifiedFreeOn must be YYYY-MM-DD');
  const enabledByDefault = descriptor.enabledByDefault === true;
  if (enabledByDefault) {
    const allowed = descriptor.status === 'verified-free' || (descriptor.status === 'experimental' && descriptor.legacy === true);
    if (!allowed) problems.push(at + ' may be enabled by default only when verified-free or a legacy experimental provider');
  }
  if (descriptor.status === 'verified-free' && (!descriptor.verifiedFreeOn || !descriptor.docs))
    problems.push(at + ' verified-free needs verifiedFreeOn and docs');
  if (['planned', 'unavailable', 'disabled'].includes(descriptor.status) && descriptor.adapter)
    problems.push(at + ' ' + descriptor.status + ' provider must not declare an adapter');
  if (descriptor.status === 'disabled' && enabledByDefault) problems.push(at + ' disabled provider cannot be enabled by default');
  return problems;
}

/** Returns a list of problems. An empty list means the registry is valid. */
function validate(list = PROVIDERS) {
  if (!Array.isArray(list)) return ['registry must be an array'];
  const problems = [];
  const seen = new Set();
  list.forEach((descriptor, index) => {
    problems.push(...problemsFor(descriptor, index));
    if (descriptor && seen.has(descriptor.id)) problems.push('duplicate provider id "' + descriptor.id + '"');
    if (descriptor) seen.add(descriptor.id);
  });
  return problems;
}

/**
 * Whether a provider may run. Planned, unavailable and disabled providers never run.
 * flags holds explicit per-provider overrides (feature flags) such as {claude: false}.
 */
function isEnabled(descriptor, flags = {}) {
  if (!descriptor) return false;
  if (['planned', 'unavailable', 'disabled'].includes(descriptor.status)) return false;
  if (typeof flags[descriptor.id] === 'boolean') return flags[descriptor.id];
  return descriptor.enabledByDefault === true;
}

function find(id, list = PROVIDERS) {
  return list.find(descriptor => descriptor.id === id) || null;
}

function enabled(flags = {}, list = PROVIDERS) {
  return list.filter(descriptor => isEnabled(descriptor, flags));
}

/** Data safe to show in the UI. Excludes notes and anything not needed to render a provider. */
function publicView(descriptor, flags = {}) {
  return {
    id: descriptor.id,
    displayName: descriptor.displayName,
    status: descriptor.status,
    enabled: isEnabled(descriptor, flags),
    adapter: descriptor.adapter || null,
    maxProfiles: descriptor.profiles?.max ?? 1,
    profilesSupported: descriptor.profiles?.supported === true,
    capabilities: { ...descriptor.capabilities, approvalModes: [...(descriptor.capabilities?.approvalModes || [])] },
    docs: descriptor.docs || null,
    verifiedFreeOn: descriptor.verifiedFreeOn || null,
  };
}

module.exports = { STATUSES, PROVIDERS, validate, isEnabled, find, enabled, publicView };
