'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { MODEL_BACKEND_CONTRACT_VERSION, normalizeModelDescriptor } = require('./contracts.cjs');

const BACKENDS = Object.freeze([
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'gemini', name: 'Google Gemini API', protocol: 'gemini', auth: 'api-key', defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta', status: 'experimental' }),
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'groq', name: 'Groq', protocol: 'openai', auth: 'api-key', defaultEndpoint: 'https://api.groq.com/openai/v1', status: 'experimental' }),
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'openrouter', name: 'OpenRouter', protocol: 'openai', auth: 'api-key', defaultEndpoint: 'https://openrouter.ai/api/v1', status: 'experimental' }),
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'opencode-zen', name: 'OpenCode Zen', protocol: 'agent-managed', auth: 'opencode-auth', defaultEndpoint: null, status: 'agent-managed' }),
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'ollama', name: 'Ollama', protocol: 'ollama', auth: 'optional', defaultEndpoint: 'http://localhost:11434', status: 'experimental' }),
  Object.freeze({ contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: 'openai-compatible', name: 'OpenAI-compatible API', protocol: 'openai', auth: 'api-key', defaultEndpoint: null, status: 'experimental' }),
]);

const ID = /^[a-z][a-z0-9-]{1,47}$/;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,200}$/;
const MAX_MODEL_PROFILES = 100;
const BACKEND_BY_ID = new Map(BACKENDS.map(item => [item.id, item]));

class ModelBackendError extends Error {
  constructor(code, message) { super(message); this.name = 'ModelBackendError'; this.code = code; }
}

function isPrivateHost(host) {
  const value = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (value === 'localhost' || value.endsWith('.localhost') || value === '::1' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:')) return true;
  if (/^127\./.test(value) || /^10\./.test(value) || /^192\.168\./.test(value)) return true;
  const match = value.match(/^172\.(\d+)\./);
  return !!(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
}

function validateEndpoint(backendId, value) {
  const descriptor = BACKEND_BY_ID.get(backendId);
  if (!descriptor) throw new ModelBackendError('backend-unknown', 'Unknown model backend.');
  if (descriptor.protocol === 'agent-managed') {
    if (value) throw new ModelBackendError('endpoint-not-supported', 'This backend is configured through its agent runtime.');
    return null;
  }
  const raw = value || descriptor.defaultEndpoint;
  if (typeof raw !== 'string' || !raw.trim()) throw new ModelBackendError('endpoint-required', 'An API endpoint is required.');
  let url;
  try { url = new URL(raw.trim()); } catch { throw new ModelBackendError('endpoint-invalid', 'The endpoint URL is invalid.'); }
  if (url.username || url.password || url.search || url.hash) throw new ModelBackendError('endpoint-invalid', 'Credentials, query strings and fragments are not allowed in endpoint URLs.');
  if (url.protocol !== 'https:' && !(backendId === 'ollama' && url.protocol === 'http:' && isPrivateHost(url.hostname))) {
    throw new ModelBackendError('endpoint-insecure', 'Use HTTPS. Plain HTTP is allowed only for a private/local Ollama endpoint.');
  }
  if (backendId !== 'openai-compatible' && descriptor.defaultEndpoint) {
    const expected = new URL(descriptor.defaultEndpoint);
    if (backendId !== 'ollama' && url.origin !== expected.origin) throw new ModelBackendError('endpoint-host-invalid', 'This provider must use its official API host.');
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}

function publicProfile(profile) {
  return Object.freeze({
    contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id: profile.id, backendId: profile.backendId, label: profile.label,
    endpoint: profile.endpoint, secretConfigured: !!profile.secretRef,
    enabled: profile.enabled !== false, createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  });
}

function normalizeModel(backendId, raw, checkedAt) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.name || '');
  if (!MODEL_ID.test(id)) return null;
  const pricing = raw.pricing && typeof raw.pricing === 'object'
    ? { prompt: raw.pricing.prompt ?? null, completion: raw.pricing.completion ?? null }
    : null;
  return normalizeModelDescriptor({
    contractVersion: MODEL_BACKEND_CONTRACT_VERSION,
    id,
    name: String(raw.name || raw.displayName || id).slice(0, 160),
    contextWindow: Number.isFinite(raw.context_length) ? raw.context_length
      : Number.isFinite(raw.inputTokenLimit) ? raw.inputTokenLimit : null,
    outputLimit: Number.isFinite(raw.outputTokenLimit) ? raw.outputTokenLimit : null,
    modalities: Array.isArray(raw.architecture?.input_modalities) ? raw.architecture.input_modalities.slice(0, 12) : null,
    pricing,
    freeStatus: 'unknown',
    toolCalling: null,
    streaming: null,
    source: backendId,
    checkedAt,
  });
}

function parseOpenAIModels(payload, backendId, checkedAt) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  return rows.map(row => normalizeModel(backendId, row, checkedAt)).filter(Boolean).slice(0, 1000);
}

function parseGeminiModels(payload, checkedAt) {
  const rows = Array.isArray(payload?.models) ? payload.models : [];
  return rows.filter(row => Array.isArray(row.supportedGenerationMethods) &&
      row.supportedGenerationMethods.includes('generateContent'))
    .map(row => normalizeModel('gemini', {
      id: String(row.name || '').replace(/^models\//, ''),
      name: row.displayName,
      inputTokenLimit: row.inputTokenLimit,
      outputTokenLimit: row.outputTokenLimit,
    }, checkedAt)).filter(Boolean).slice(0, 1000);
}

function parseOllamaModels(payload, checkedAt) {
  const rows = Array.isArray(payload?.models) ? payload.models : [];
  return rows.map(row => normalizeModel('ollama', {
    id: row.name || row.model,
    name: row.name || row.model,
  }, checkedAt)).filter(Boolean).slice(0, 1000);
}

class FileProfileStore {
  constructor(file) {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw new TypeError('Profile store path must be absolute');
    this.file = file;
    this.queue = Promise.resolve();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  }
  _read() {
    if (!fs.existsSync(this.file)) return [];
    let rows;
    try { rows = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
    catch { throw new ModelBackendError('profile-store-corrupt', 'The model profile store is unreadable.'); }
    if (!Array.isArray(rows) || rows.some(row => !row || row.contractVersion != null && row.contractVersion !== MODEL_BACKEND_CONTRACT_VERSION || typeof row.id !== 'string' || !ID.test(row.id) ||
      !BACKEND_BY_ID.has(row.backendId) || typeof row.endpoint !== 'string' && row.endpoint !== null ||
      row.secretRef != null && typeof row.secretRef !== 'string')) {
      throw new ModelBackendError('profile-store-corrupt', 'The model profile store has an invalid structure.');
    }
    return rows;
  }
  _write(rows) {
    const temporary = this.file + '.tmp-' + process.pid + '-' + crypto.randomUUID();
    try {
      fs.writeFileSync(temporary, JSON.stringify(rows), { encoding: 'utf8', mode: 0o600, flag: 'w' });
      fs.renameSync(temporary, this.file);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch {}
      throw new ModelBackendError('profile-store-write', 'The model profile store could not be saved.');
    }
  }
  async get(id) { return this._read().find(row => row.id === id) || null; }
  async list() { return this._read(); }
  _mutate(operation) {
    const task = this.queue.then(operation);
    this.queue = task.catch(() => {});
    return task;
  }
  async put(profile) {
    return this._mutate(() => {
      const rows = this._read();
      const index = rows.findIndex(row => row.id === profile.id);
      if (index < 0 && rows.length >= MAX_MODEL_PROFILES) throw new ModelBackendError('profile-limit', 'A maximum of 100 model profiles can be stored.');
      if (index < 0) rows.push(profile); else rows[index] = profile;
      this._write(rows);
    });
  }
  async delete(id) { return this._mutate(() => this._write(this._read().filter(row => row.id !== id))); }
}

class ModelBackendManager {
  constructor({ fetchImpl = globalThis.fetch, secretStore, profileStore, clock = () => Date.now(), timeoutMs = 30000 } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
    if (!secretStore || !['put', 'get', 'delete'].every(key => typeof secretStore[key] === 'function'))
      throw new TypeError('secretStore must implement put, get and delete');
    this.fetch = fetchImpl;
    this.secrets = secretStore;
    this.profiles = profileStore || new Map();
    this.clock = clock;
    this.timeoutMs = Math.max(1000, Math.min(120000, Number(timeoutMs) || 30000));
    this.catalogs = new Map();
  }

  async _profile(id, { includeDisabled = false } = {}) {
    const profile = this.profiles instanceof Map ? this.profiles.get(id) : await this.profiles.get(id);
    if (!profile || (!includeDisabled && profile.enabled === false)) throw new ModelBackendError('profile-unavailable', 'The selected model profile is unavailable.');
    return profile;
  }

  async createProfile({ id, backendId, label, endpoint, apiKey, enabled = true }) {
    if (typeof id !== 'string' || !ID.test(id)) throw new ModelBackendError('profile-id-invalid', 'The profile ID is invalid.');
    const descriptor = BACKEND_BY_ID.get(backendId);
    if (!descriptor) throw new ModelBackendError('backend-unknown', 'Unknown model backend.');
    const normalizedEndpoint = validateEndpoint(backendId, endpoint);
    if (descriptor.auth === 'api-key' && (typeof apiKey !== 'string' || !apiKey.trim()))
      throw new ModelBackendError('api-key-required', 'An API key is required for this backend.');
    if (descriptor.auth === 'opencode-auth')
      throw new ModelBackendError('agent-managed', 'OpenCode Zen is managed by the official OpenCode account/provider configuration.');
    const existing = await this._profileExists(id);
    if (existing) throw new ModelBackendError('profile-exists', 'A profile with this ID already exists.');
    if ((await this.listProfiles()).length >= MAX_MODEL_PROFILES) throw new ModelBackendError('profile-limit', 'A maximum of 100 model profiles can be stored.');
    let secretRef = null;
    try {
      if (typeof apiKey === 'string' && apiKey.trim()) secretRef = await this.secrets.put('model-backend:' + id, apiKey.trim());
      const profile = { contractVersion: MODEL_BACKEND_CONTRACT_VERSION, id, backendId, label: String(label || descriptor.name).slice(0, 80), endpoint: normalizedEndpoint,
        secretRef, enabled: enabled !== false, createdAt: this.clock(), updatedAt: this.clock() };
      await this._putProfile(profile);
      return publicProfile(profile);
    } catch (error) {
      if (secretRef) { try { await this.secrets.delete(secretRef); } catch {} }
      throw error;
    }
  }

  async _profileExists(id) {
    return this.profiles instanceof Map ? this.profiles.has(id) : !!(await this.profiles.get(id));
  }
  async _putProfile(profile) {
    if (this.profiles instanceof Map) this.profiles.set(profile.id, profile);
    else await this.profiles.put(profile);
  }
  async listProfiles() {
    const rows = this.profiles instanceof Map ? [...this.profiles.values()] : await this.profiles.list();
    return rows.map(publicProfile);
  }
  async setProfileEnabled(id, enabled) {
    if (typeof enabled !== 'boolean') throw new ModelBackendError('profile-enabled-invalid', 'The profile enabled state must be boolean.');
    const profile = await this._profile(id, { includeDisabled: true });
    const updated = { ...profile, enabled, updatedAt: this.clock() };
    await this._putProfile(updated);
    if (!enabled) this.catalogs.delete(id);
    return publicProfile(updated);
  }

  async removeProfile(id) {
    const profile = await this._profile(id, { includeDisabled: true });
    if (profile.secretRef) await this.secrets.delete(profile.secretRef);
    if (this.profiles instanceof Map) this.profiles.delete(id); else await this.profiles.delete(id);
    this.catalogs.delete(id);
    return { removed: true, id };
  }

  async _request(url, options = {}) {
    const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
    try {
      const response = await this.fetch(url, { ...options, signal, redirect: 'error' });
      if (!response || typeof response.ok !== 'boolean') throw new ModelBackendError('network-invalid', 'The model backend returned an invalid response.');
      if (!response.ok) throw new ModelBackendError('http-' + response.status, 'Model backend request failed (HTTP ' + response.status + ').');
      return { response, signal, timeoutSignal };
    } catch (error) {
      if (error instanceof ModelBackendError) throw error;
      if (options.signal?.aborted) throw new ModelBackendError('cancelled', 'The model request was cancelled.');
      if (timeoutSignal.aborted) throw new ModelBackendError('timeout', 'The model backend request timed out.');
      throw new ModelBackendError('network', 'The model backend could not be reached.');
    }
  }
  async _headers(profile) {
    const headers = { Accept: 'application/json' };
    if (profile.secretRef) {
      const key = await this.secrets.get(profile.secretRef);
      if (typeof key !== 'string' || !key) throw new ModelBackendError('secret-missing', 'The API key for this profile is unavailable.');
      if (profile.backendId === 'gemini') headers['x-goog-api-key'] = key;
      else headers.Authorization = 'Bearer ' + key;
    }
    return headers;
  }

  async listModels(profileId, { force = false, signal } = {}) {
    const profile = await this._profile(profileId);
    const descriptor = BACKEND_BY_ID.get(profile.backendId);
    if (descriptor.protocol === 'agent-managed') throw new ModelBackendError('agent-managed', 'Models for this backend are listed by the OpenCode agent runtime.');
    const cached = this.catalogs.get(profileId);
    if (!force && cached && this.clock() - cached.checkedAt < 300000) return cached.models;
    const headers = await this._headers(profile);
    let url;
    if (descriptor.protocol === 'gemini') url = profile.endpoint + '/models';
    else if (descriptor.protocol === 'ollama') url = profile.endpoint + '/api/tags';
    else url = profile.endpoint.replace(/\/+$/, '') + '/models';
    const { response } = await this._request(url, { method: 'GET', headers, signal });
    let payload;
    try { payload = await response.json(); } catch { throw new ModelBackendError('response-invalid', 'The model backend returned invalid JSON.'); }
    const checkedAt = this.clock();
    const models = descriptor.protocol === 'gemini' ? parseGeminiModels(payload, checkedAt)
      : descriptor.protocol === 'ollama' ? parseOllamaModels(payload, checkedAt)
      : parseOpenAIModels(payload, profile.backendId, checkedAt);
    this.catalogs.set(profileId, { checkedAt, models });
    return models;
  }

  async chat(profileId, modelId, messages, { signal, onDelta } = {}) {
    const profile = await this._profile(profileId);
    const descriptor = BACKEND_BY_ID.get(profile.backendId);
    if (descriptor.protocol === 'agent-managed') throw new ModelBackendError('agent-managed', 'This model backend must be used through its official agent runtime.');
    if (typeof modelId !== 'string' || !MODEL_ID.test(modelId)) throw new ModelBackendError('model-id-invalid', 'The model ID is invalid.');
    if (!Array.isArray(messages) || !messages.length || messages.length > 100) throw new ModelBackendError('messages-invalid', 'Provide between 1 and 100 messages.');
    const normalized = messages.map(message => {
      if (!message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || message.content.length > 200000)
        throw new ModelBackendError('messages-invalid', 'A chat message is invalid.');
      return { role: message.role, content: message.content };
    });
    const headers = { ...(await this._headers(profile)), 'Content-Type': 'application/json', Accept: 'text/event-stream, application/x-ndjson' };
    let url, body, format;
    if (descriptor.protocol === 'gemini') {
      const system = normalized.filter(item => item.role === 'system').map(item => item.content).join('\n');
      const contents = normalized.filter(item => item.role !== 'system').map(item => ({
        role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content }],
      }));
      url = profile.endpoint + '/models/' + encodeURIComponent(modelId) + ':streamGenerateContent?alt=sse';
      body = JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents });
      format = 'sse-gemini';
    } else if (descriptor.protocol === 'ollama') {
      url = profile.endpoint + '/api/chat';
      body = JSON.stringify({ model: modelId, messages: normalized, stream: true });
      format = 'ndjson-ollama';
    } else {
      url = profile.endpoint.replace(/\/+$/, '') + '/chat/completions';
      body = JSON.stringify({ model: modelId, messages: normalized, stream: true });
      format = 'sse-openai';
    }
    const { response, signal: requestSignal, timeoutSignal } = await this._request(url, { method: 'POST', headers, body, signal });
    if (!response.body || typeof response.body.getReader !== 'function')
      throw new ModelBackendError('stream-unsupported', 'The model backend did not return a readable stream.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', text = '';
    const emit = delta => {
      if (!delta) return;
      text += delta;
      if (text.length > 1000000) throw new ModelBackendError('response-too-large', 'The model response exceeded the size limit.');
      if (typeof onDelta === 'function') onDelta(delta);
    };
    const consume = line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let data = trimmed;
      if (format.startsWith('sse-')) {
        if (!trimmed.startsWith('data:')) return;
        data = trimmed.slice(5).trim();
        if (data === '[DONE]') return;
      }
      let value;
      try { value = JSON.parse(data); } catch { return; }
      if (format === 'sse-openai') emit(value.choices?.[0]?.delta?.content || '');
      else if (format === 'ndjson-ollama') emit(value.message?.content || '');
      else if (format === 'sse-gemini') {
        const parts = value.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) for (const part of parts) if (typeof part.text === 'string') emit(part.text);
      }
    };
    try {
      while (true) {
        if (requestSignal.aborted) throw new ModelBackendError(signal?.aborted ? 'cancelled' : 'timeout', signal?.aborted ? 'The model request was cancelled.' : 'The model backend request timed out.');
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).replace(/\r$/, '');
          buffer = buffer.slice(index + 1);
          consume(line);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) consume(buffer);
      return { backendId: profile.backendId, profileId, model: modelId, text };
    } catch (error) {
      await reader.cancel().catch(() => {});
      if (error instanceof ModelBackendError) throw error;
      if (signal?.aborted) throw new ModelBackendError('cancelled', 'The model request was cancelled.');
      if (timeoutSignal.aborted) throw new ModelBackendError('timeout', 'The model backend request timed out.');
      throw new ModelBackendError('stream-failed', 'The model response stream ended unexpectedly.');
    } finally { reader.releaseLock(); }
  }
}

module.exports = {
  BACKENDS, ModelBackendError, ModelBackendManager, FileProfileStore, validateEndpoint,
  normalizeModel, parseOpenAIModels, parseGeminiModels, parseOllamaModels,
};
