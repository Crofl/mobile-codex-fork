'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOpenCodeAcpLaunch, buildOpenCodeMobileMcpServer, createOpenCodeAcpClient, OPEN_CODE_CLIENT_CAPABILITIES } = require('../app/src/main/assets/rooms/opencode-acp.cjs');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

function childProcess() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  return child;
}

test('OpenCode V2 builds ACP v1 launch arguments and optional protocol logging', () => {
  assert.deepEqual(buildOpenCodeAcpLaunch('/app/bin/opencode'), {
    command: '/app/bin/opencode', args: ['acp'],
  });
  assert.deepEqual(buildOpenCodeAcpLaunch('/app/bin/opencode', { printLogs: true }), {
    command: '/app/bin/opencode', args: ['--print-logs', 'acp'],
  });
});

test('OpenCode terminal login is a separate ACP --login terminal process', () => {
  assert.deepEqual(buildOpenCodeAcpLaunch('/app/bin/opencode', { login: true }), {
    command: '/app/bin/opencode', args: ['acp', '--login'],
  });
  assert.deepEqual(buildOpenCodeAcpLaunch('/app/bin/opencode', { login: true, printLogs: true }).args,
    ['--print-logs', 'acp', '--login']);
});

test('OpenCode launcher rejects relative executable and workspace paths', () => {
  assert.throws(() => buildOpenCodeAcpLaunch('opencode'), /absolute path/);
  assert.throws(() => createOpenCodeAcpClient(childProcess(), { cwd: 'relative/project' }), /absolute path/);
});

test('OpenCode client pins ACP v1 and terminal-auth capability regardless of generic defaults', () => {
  const child = childProcess();
  const client = createOpenCodeAcpClient(child, { cwd: '/workspace/project' });
  assert.equal(client.protocolVersion, 1);
  assert.deepEqual(client.clientCapabilities, OPEN_CODE_CLIENT_CAPABILITIES);
  assert.deepEqual(client._initializeParams(1), {
    protocolVersion: 1,
    clientCapabilities: { auth: { terminal: true } },
    clientInfo: { name: 'mobile-codex', version: '0.1.0' },
  });
  client.transport.close();
});

test('OpenCode ACP v1 receives only the app-owned permission-gated Mobile MCP relay', () => {
  assert.deepEqual(buildOpenCodeMobileMcpServer(), {
    name: 'mobile',
    command: '/usr/bin/python3',
    args: ['/workspace/mobile-mcp.py', '/workspace/run.json'],
    env: [],
  });
  assert.throws(() => buildOpenCodeMobileMcpServer({ script: 'mobile-mcp.py' }), /absolute path/);
  assert.throws(() => buildOpenCodeMobileMcpServer({ config: '../run.json' }), /absolute path/);
  assert.throws(() => buildOpenCodeMobileMcpServer({ config: '/workspace/run\0.json' }), /absolute path/);
});

test('OpenCode session/new receives the exact permission-gated Mobile MCP stdio relay', async () => {
  const child = childProcess();
  const requests = [];
  child.stdin.on('data', chunk => {
    for (const line of chunk.toString().split('\n')) {
      if (!line.trim()) continue;
      const request = JSON.parse(line);
      requests.push(request);
    }
  });
  const client = createOpenCodeAcpClient(child, {
    cwd: '/workspace/project',
    mcpServers: [buildOpenCodeMobileMcpServer()],
  });
  client.transport.requestTimeoutMs = 2000;
  const respond = (method, result) => {
    const request = requests.findLast(item => item.method === method);
    assert.ok(request, 'missing ' + method);
    child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n');
  };
  const initialized = client.initialize();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[0].params.protocolVersion, 1);
  respond('initialize', { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { close: true } }, authMethods: [] });
  await initialized;
  const created = client.createSession();
  await new Promise(resolve => setImmediate(resolve));
  const sessionRequest = requests.find(item => item.method === 'session/new');
  assert.deepEqual(sessionRequest.params.mcpServers, [{
    name: 'mobile',
    command: '/usr/bin/python3',
    args: ['/workspace/mobile-mcp.py', '/workspace/run.json'],
    env: [],
  }]);
  respond('session/new', { sessionId: 'opencode-session' });
  await created;
  assert.equal(client.sessionId, 'opencode-session');
  await client.dispose();
});


test('OpenCode ACP client can set the selected model after creating a session', async () => {
  const child = childProcess();
  const requests = [];
  child.stdin.on('data', chunk => {
    for (const line of chunk.toString().split('\n')) if (line.trim()) requests.push(JSON.parse(line));
  });
  const client = createOpenCodeAcpClient(child, { cwd: '/workspace/project' });
  client.transport.requestTimeoutMs = 2000;
  const respond = (method, result) => {
    const request = requests.findLast(item => item.method === method);
    assert.ok(request, 'missing ' + method);
    child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n');
  };
  const initialized = client.initialize();
  await new Promise(resolve => setImmediate(resolve));
  respond('initialize', { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: { close: true, resume: true } }, authMethods: [] });
  await initialized;
  const created = client.createSession();
  await new Promise(resolve => setImmediate(resolve));
  respond('session/new', { sessionId: 'ses_mobile', configOptions: [{ id: 'model', options: [{ value: 'anthropic/claude-sonnet-4-5' }] }] });
  await created;
  const selected = client.setConfigOption('model', 'anthropic/claude-sonnet-4-5');
  await new Promise(resolve => setImmediate(resolve));
  const request = requests.find(item => item.method === 'session/set_config_option');
  assert.deepEqual(request.params, { sessionId: 'ses_mobile', configId: 'model', value: 'anthropic/claude-sonnet-4-5' });
  respond('session/set_config_option', {});
  await selected;
  await client.dispose();
});

test('OpenCode ACP prompt forwards validated image blocks as native ACP content', async () => {
  const child = childProcess();
  const requests = [];
  child.stdin.on('data', chunk => {
    for (const line of chunk.toString().split('\n')) if (line.trim()) requests.push(JSON.parse(line));
  });
  const client = createOpenCodeAcpClient(child, { cwd: '/workspace/project' });
  client.transport.requestTimeoutMs = 2000;
  const initialized = client.initialize();
  await new Promise(resolve => setImmediate(resolve));
  const init = requests.find(item => item.method === 'initialize');
  child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: init.id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } }) + '\n');
  await initialized;
  const created = client.createSession();
  await new Promise(resolve => setImmediate(resolve));
  const create = requests.find(item => item.method === 'session/new');
  child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: create.id, result: { sessionId: 'ses_image' } }) + '\n');
  await created;
  const prompt = client.prompt('Describe this', { images: [{ mime: 'image/png', data: 'aW1n' }] });
  await new Promise(resolve => setImmediate(resolve));
  const request = requests.find(item => item.method === 'session/prompt');
  assert.deepEqual(request.params.prompt, [
    { type: 'text', text: 'Describe this' },
    { type: 'image', mimeType: 'image/png', data: 'aW1n' },
  ]);
  child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { stopReason: 'end_turn' } }) + '\n');
  await prompt;
  await client.dispose();
});


test('OpenCode ACP v1 prompt uses the provider turn timeout rather than the short RPC default', async () => {
  const child = childProcess();
  const client = createOpenCodeAcpClient(child, { cwd: '/workspace/project' });
  const original = client.transport.request.bind(client.transport);
  let promptTimeout = 0;
  client.transport.request = (method, params, options) => {
    if (method === 'session/prompt') promptTimeout = options?.timeoutMs || 0;
    return Promise.resolve(method === 'session/prompt' ? { stopReason: 'end_turn' } : original(method, params, options));
  };
  client.initialized = true;
  client.sessionId = 'ses_timeout';
  await client.prompt('long task');
  assert.equal(promptTimeout, 600000);
  client.transport.close();
});
