'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TaskStore, TaskStoreError } = require('../app/src/main/assets/rooms/task-store.cjs');

function tempStore() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-task-store-'));
  return { directory, file: path.join(directory, 'tasks.json'), cleanup: () => fs.rmSync(directory, { recursive: true, force: true }) };
}

test('task lifecycle persists states and bounded event metadata without prompts or secret content', async () => {
  const temp = tempStore();
  try {
    const store = new TaskStore(temp.file, { clock: () => 1000 });
    await store.create({
      runId: 'run-1', sessionId: 'chat-1', provider: 'opencode', memberId: 'agent-1',
      projectKey: 'project-1', mode: 'write', nativeSession: 'native-1',
      resumeSupported: true, prompt: 'PRIVATE PROMPT must never be persisted',
    });
    await store.transition('run-1', 'analyzing');
    await store.transition('run-1', 'running');
    await store.updateSession('run-1', 'native-session-2');
    await store.appendEvent('run-1', 'approval');
    await store.appendEvent('run-1', 'tool');
    await store.transition('run-1', 'completed');
    const task = store.get('run-1');
    assert.equal(task.state, 'completed');
    assert.equal(task.nativeSession, 'native-session-2');
    assert.deepEqual(task.events.map(event => event.kind), ['queued','analyzing','running','session','approval','tool','completed']);
    const saved = fs.readFileSync(temp.file, 'utf8');
    assert.equal(saved.includes('PRIVATE PROMPT'), false);
    assert.equal(saved.includes('PRIVATE'), false);
    assert.equal(fs.statSync(temp.file).mode & 0o077, 0);
  } finally { temp.cleanup(); }
});

test('interrupted tasks enter recovery without replaying actions', async () => {
  const temp = tempStore();
  try {
    let now = 10;
    const first = new TaskStore(temp.file, { clock: () => now++ });
    await first.create({ runId: 'run-2', sessionId: 'chat-2', provider: 'copilot', memberId: 'agent-2', resumeSupported: true });
    await first.transition('run-2', 'analyzing');
    await first.transition('run-2', 'running');
    await first.updateSession('run-2', 'copilot-session');
    const restarted = new TaskStore(temp.file, { clock: () => now++ });
    const recovered = restarted.get('run-2');
    assert.equal(recovered.state, 'recovering');
    assert.equal(recovered.nativeSession, 'copilot-session');
    assert.equal(recovered.recovery.mode, 'remote-session-may-be-resumable');
    assert.equal(recovered.recovery.autoReplay, false);
    assert.match(recovered.recovery.message, /No action was replayed/);
  } finally { temp.cleanup(); }
});

test('tasks without provider resume support recover as context-only and cancelling becomes cancelled', async () => {
  const temp = tempStore();
  try {
    const first = new TaskStore(temp.file);
    await first.create({ runId: 'run-3', sessionId: 'chat-3', provider: 'model-api', memberId: 'agent-3', resumeSupported: false });
    await first.transition('run-3', 'analyzing');
    await first.transition('run-3', 'running');
    await first.transition('run-3', 'cancelling');
    const restarted = new TaskStore(temp.file);
    assert.equal(restarted.get('run-3').state, 'cancelled');

    await first.create({ runId: 'run-4', sessionId: 'chat-4', provider: 'model-api', memberId: 'agent-4' });
    await first.transition('run-4', 'analyzing');
    await first.transition('run-4', 'running');
    const secondRestart = new TaskStore(temp.file);
    assert.equal(secondRestart.get('run-4').state, 'recovering');
    assert.equal(secondRestart.get('run-4').recovery.mode, 'context-only');
  } finally { temp.cleanup(); }
});

test('task state transitions reject invalid jumps and redact stored errors', async () => {
  const temp = tempStore();
  try {
    const store = new TaskStore(temp.file);
    await store.create({ runId: 'run-5', sessionId: 'chat-5', provider: 'claude', memberId: 'agent-5' });
    await assert.rejects(store.transition('run-5', 'completed'), { code: 'task-transition-invalid' });
    await store.transition('run-5', 'analyzing');
    await store.transition('run-5', 'failed', { error: 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345' });
    assert.equal(store.get('run-5').error.includes('abcdefghijklmnopqrstuvwxyz'), false);
    assert.equal(store.get('run-5').state, 'failed');
  } finally { temp.cleanup(); }
});


test('task store is packaged, allowlisted and surfaced in the recovery settings UI', () => {
  const root = path.join(__dirname, '../app/src/main');
  const bridge = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  const engine = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/Engine.java'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'assets/rooms/service.cjs'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'assets/web/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'assets/web/app.js'), 'utf8');
  const ui = fs.readFileSync(path.join(root, 'assets/web/tasks-ui.js'), 'utf8');
  assert.ok(bridge.includes('"task-store.cjs"'));
  assert.ok(engine.includes('"agents.tasks.list"'));
  assert.ok(engine.includes('"agents.tasks.get"'));
  assert.ok(service.includes('new TaskStore'));
  assert.ok(service.includes("taskStore.transition(runId,'analyzing')"));
  assert.ok(service.includes("taskStore.transition(runId,'completed'"));
  assert.ok(service.includes("taskStore.transition(runId,'cancelling')"));
  assert.ok(service.includes("case 'agents.tasks.list'"));
  assert.ok(html.includes('data-settings-tab="tasks"'));
  assert.ok(html.includes('tasks-ui.js'));
  assert.ok(app.includes("window.MobileCodexTasks?.init"));
  assert.ok(ui.includes("call('agents.tasks.list'"));
  assert.ok(!ui.includes('promptText'));
});

test('task store rejects corrupt and unsupported schemas', () => {
  const temp = tempStore();
  try {
    fs.writeFileSync(temp.file, '{bad');
    assert.throws(() => new TaskStore(temp.file), { code: 'task-store-corrupt' });
    fs.writeFileSync(temp.file, JSON.stringify({ schemaVersion: 99, tasks: [] }));
    assert.throws(() => new TaskStore(temp.file), { code: 'task-store-corrupt' });
  } finally { temp.cleanup(); }
});
