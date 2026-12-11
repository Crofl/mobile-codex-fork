'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ModelBackendManager, FileProfileStore, validateEndpoint } = require('../app/src/main/assets/rooms/model-backends.cjs');

function stores() {
  const values = new Map();
  return {
    values,
    secretStore: {
      async put(name, value) { const ref = 'ref-' + name; values.set(ref, value); return ref; },
      async get(ref) { return values.get(ref); },
      async delete(ref) { values.delete(ref); },
    },
  };
}

test('backend endpoints require TLS except private/local Ollama endpoints', () => {
  assert.equal(validateEndpoint('ollama', 'http://127.0.0.1:11434'), 'http://127.0.0.1:11434');
  assert.equal(validateEndpoint('ollama', 'http://192.168.1.20:11434'), 'http://192.168.1.20:11434');
  assert.equal(validateEndpoint('ollama', 'http://10.0.0.8:11434'), 'http://10.0.0.8:11434');
  assert.equal(validateEndpoint('ollama', 'http://172.16.0.8:11434'), 'http://172.16.0.8:11434');
  assert.equal(validateEndpoint('ollama', 'http://[fc00::1]:11434'), 'http://[fc00::1]:11434');
  assert.equal(validateEndpoint('ollama', 'http://[fd12:3456::1]:11434'), 'http://[fd12:3456::1]:11434');
  assert.equal(validateEndpoint('ollama', 'http://[fe80::1]:11434'), 'http://[fe80::1]:11434');
  assert.throws(() => validateEndpoint('ollama', 'http://fc.attacker.example:11434'), { code: 'endpoint-insecure' });
  assert.throws(() => validateEndpoint('ollama', 'http://fd.attacker.example:11434'), { code: 'endpoint-insecure' });
  assert.throws(() => validateEndpoint('ollama', 'http://8.8.8.8:11434'), { code: 'endpoint-insecure' });
  assert.equal(validateEndpoint('ollama', 'https://ollama.example.com'), 'https://ollama.example.com');
  assert.throws(() => validateEndpoint('ollama', 'http://example.com'), { code: 'endpoint-insecure' });
  assert.throws(() => validateEndpoint('groq', 'http://127.0.0.1:8080'), { code: 'endpoint-insecure' });
  assert.throws(() => validateEndpoint('openai-compatible', 'https://user:pass@example.com/v1'), { code: 'endpoint-invalid' });
  assert.throws(() => validateEndpoint('openai-compatible', 'https://example.com/v1?key=secret'), { code: 'endpoint-invalid' });
  assert.throws(() => validateEndpoint('groq', 'https://attacker.example/v1'), { code: 'endpoint-host-invalid' });
});

test('profiles store API keys only in the secret store and expose safe metadata', async () => {
  const { secretStore, values } = stores();
  const manager = new ModelBackendManager({ secretStore });
  const profile = await manager.createProfile({ id: 'gr1', backendId: 'groq', label: 'Primary Groq', apiKey: 'secret-value' });
  assert.equal(profile.secretConfigured, true);
  assert.equal(JSON.stringify(profile).includes('secret-value'), false);
  assert.equal(JSON.stringify(await manager.listProfiles()).includes('secret-value'), false);
  assert.equal(values.get('ref-model-backend:gr1'), 'secret-value');
  await manager.removeProfile('gr1');
  assert.equal(values.size, 0);
});


test('model profiles can be disabled without deleting encrypted credentials', async () => {
  const { secretStore, values } = stores();
  const manager = new ModelBackendManager({ secretStore });
  await manager.createProfile({ id: 'gr-toggle', backendId: 'groq', label: 'Groq', apiKey: 'secret-value' });
  const disabled = await manager.setProfileEnabled('gr-toggle', false);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.secretConfigured, true);
  assert.equal(values.get('ref-model-backend:gr-toggle'), 'secret-value');
  await assert.rejects(manager.listModels('gr-toggle'), { code: 'profile-unavailable' });
  const enabled = await manager.setProfileEnabled('gr-toggle', true);
  assert.equal(enabled.enabled, true);
  assert.equal(values.get('ref-model-backend:gr-toggle'), 'secret-value');
  await manager.removeProfile('gr-toggle');
  assert.equal(values.size, 0);
});

test('file profile store persists only non-secret metadata and rejects corrupt data', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-model-profiles-'));
  const file = path.join(directory, 'profiles.json');
  try {
    const store = new FileProfileStore(file);
    await store.put({ id: 'gr1', backendId: 'groq', label: 'Groq', endpoint: 'https://api.groq.com/openai/v1',
      secretRef: 'opaque-secret-reference', enabled: true, createdAt: 1, updatedAt: 1 });
    const contents = fs.readFileSync(file, 'utf8');
    assert.equal(contents.includes('secret-value'), false);
    assert.equal((await store.get('gr1')).secretRef, 'opaque-secret-reference');
    assert.equal(fs.statSync(file).mode & 0o077, 0);
    fs.writeFileSync(file, '{broken');
    await assert.rejects(store.list(), { code: 'profile-store-corrupt' });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('model backend profiles have no application-defined count cap', async () => {
  const { secretStore } = stores();
  const manager = new ModelBackendManager({ secretStore });
  for (let index = 0; index < 128; index++) {
    await manager.createProfile({ id: 'ol-' + index, backendId: 'ollama' });
  }
  await manager.createProfile({ id: 'ol-129', backendId: 'ollama' });
  assert.equal((await manager.listProfiles()).length, 129);
});

test('Gemini catalog uses the API-key header and only lists generation-capable models', async () => {
  const { secretStore } = stores();
  let seen;
  const manager = new ModelBackendManager({ secretStore, fetchImpl: async (url, options) => {
    seen = { url, options };
    return new Response(JSON.stringify({ models: [
      { name: 'models/gemini-pro', displayName: 'Gemini Pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1000 },
      { name: 'models/embedder', supportedGenerationMethods: ['embedContent'] },
    ] }), { status: 200 });
  }});
  await manager.createProfile({ id: 'gm1', backendId: 'gemini', apiKey: 'gemini-secret' });
  const models = await manager.listModels('gm1');
  assert.equal(seen.url, 'https://generativelanguage.googleapis.com/v1beta/models');
  assert.equal(seen.options.headers['x-goog-api-key'], 'gemini-secret');
  assert.equal('Authorization' in seen.options.headers, false);
  assert.deepEqual(models.map(model => model.id), ['gemini-pro']);
  assert.equal(models[0].contextWindow, 1000);
  assert.equal(models[0].freeStatus, 'unknown');
});

test('OpenAI-compatible streaming emits text deltas and keeps secrets out of errors', async () => {
  const { secretStore } = stores();
  let seen;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: {"choices":[{"delta":{"content":" world"}}]}\n\ndata: [DONE]\n'));
      controller.close();
    },
  });
  const manager = new ModelBackendManager({ secretStore, fetchImpl: async (url, options) => {
    seen = { url, options };
    return new Response(stream, { status: 200 });
  }});
  await manager.createProfile({ id: 'oa1', backendId: 'openai-compatible', endpoint: 'https://models.example.com/v1', apiKey: 'do-not-leak' });
  const deltas = [];
  const result = await manager.chat('oa1', 'model-a', [{ role: 'user', content: 'Hi' }], { onDelta: value => deltas.push(value) });
  assert.equal(seen.url, 'https://models.example.com/v1/chat/completions');
  assert.equal(seen.options.headers.Authorization, 'Bearer do-not-leak');
  assert.deepEqual(deltas, ['Hello', ' world']);
  assert.equal(result.text, 'Hello world');
});

test('Ollama supports private-network NDJSON streaming without inventing free status', async () => {
  const { secretStore } = stores();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"message":{"content":"local"}}\n{"done":true}\n'));
      controller.close();
    },
  });
  const manager = new ModelBackendManager({ secretStore, fetchImpl: async (url) => {
    if (url.endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] }), { status: 200 });
    return new Response(stream, { status: 200 });
  }});
  await manager.createProfile({ id: 'ol1', backendId: 'ollama' });
  const models = await manager.listModels('ol1', { force: true });
  assert.equal(models[0].id, 'qwen2.5:7b');
  assert.equal(models[0].freeStatus, 'unknown');
  const result = await manager.chat('ol1', 'qwen2.5:7b', [{ role: 'user', content: 'hello' }]);
  assert.equal(result.text, 'local');
});

test('OpenCode Zen remains managed by official OpenCode auth rather than a fake API adapter', async () => {
  const { secretStore } = stores();
  const manager = new ModelBackendManager({ secretStore });
  await assert.rejects(
    manager.createProfile({ id: 'zen1', backendId: 'opencode-zen' }),
    { code: 'agent-managed' },
  );
});

test('HTTP errors are normalized and never include response bodies or API keys', async () => {
  const { secretStore } = stores();
  const manager = new ModelBackendManager({ secretStore, fetchImpl: async () =>
    new Response('secret-value provider error details', { status: 401 }) });
  await manager.createProfile({ id: 'gr2', backendId: 'groq', apiKey: 'secret-value' });
  await assert.rejects(manager.listModels('gr2', { force: true }), error => {
    assert.equal(error.code, 'http-401');
    assert.equal(error.message.includes('secret-value'), false);
    assert.equal(error.message.includes('provider error details'), false);
    return true;
  });
});
