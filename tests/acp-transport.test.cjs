'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { AcpTransport } = require('../app/src/main/assets/rooms/acp-transport.cjs');

function harness(options = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const written = [];
  child.stdin.on('data', chunk => {
    const lines = chunk.toString().trim().split('\n');
    for (const line of lines) if (line) written.push(JSON.parse(line));
  });
  return { child, written, transport: new AcpTransport(child, options) };
}

test('request correlates response and supports split UTF-8 frames', async () => {
  const h = harness();
  const pending = h.transport.request('initialize', { protocolVersion: 1 });
  const request = h.written[0];
  assert.equal(request.method, 'initialize');
  h.child.stdout.write(Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { protocolVersion: 1 } }) + '\n'));
  assert.deepEqual(await pending, { protocolVersion: 1 });
  h.transport.close();
});

test('notifications and inbound requests are routed independently', async () => {
  const calls = [], h = harness({ onNotification: (method, params) => calls.push([method, params]),
    onRequest: async (method, params) => ({ accepted: method === 'session/request_permission', scope: params.scope }) });
  h.child.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { update: 1 } }) + '\n');
  h.child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'session/request_permission', params: { scope: 'write' } }) + '\n');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [['session/update', { update: 1 }]]);
  assert.deepEqual(h.written.at(-1), { jsonrpc: '2.0', id: 42, result: { accepted: true, scope: 'write' } });
  h.transport.close();
});

test('remote errors reject only the matching request', async () => {
  const h = harness();
  const pending = h.transport.request('session/new');
  h.child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: h.written[0].id, error: { code: -32001, message: 'auth required' } }) + '\n');
  await assert.rejects(pending, error => error.code === -32001 && error.message === 'auth required');
  h.transport.close();
});

test('malformed JSON and oversized frames close the connection and reject pending requests', async () => {
  const h = harness({ maxMessageBytes: 1024 });
  const pending = h.transport.request('initialize');
  h.child.stdout.write('{broken}\n');
  await assert.rejects(pending, /malformed JSON/);
  assert.equal(h.transport.closed, true);
  const huge = harness({ maxMessageBytes: 1024 });
  huge.child.stdout.write('x'.repeat(1100));
  assert.equal(huge.transport.closed, true);
});

test('close rejects every outstanding request and reports the failure once', async () => {
  const errors = [], h = harness({ onError: error => errors.push(error) });
  const first = h.transport.request('initialize');
  const second = h.transport.request('session/new');
  h.child.emit('close', 1, null);
  await assert.rejects(first, /exited/);
  await assert.rejects(second, /exited/);
  assert.equal(errors.length, 1);
});
