'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOpenCodeAcpLaunch, createOpenCodeAcpClient, OPEN_CODE_CLIENT_CAPABILITIES } = require('../app/src/main/assets/rooms/opencode-acp.cjs');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

function childProcess() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  return child;
}

test('OpenCode V2 launches its ACP v1 endpoint with protocol logs isolated on stderr', () => {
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
