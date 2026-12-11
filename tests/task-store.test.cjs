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
      resumeSupported: true, prompt: 'PRIVATE_PROMPT_SENTINEL must never be persisted',
      delta: 'PRIVATE_DELTA_SENTINEL must never be persisted',
    });
    await store.transition('run-1', 'analyzing');
    await store.transition('run-1', 'running');
    await store.updateSession('run-1', 'native-session-2');
    await store.appendEvent('run-1', 'session');
    await store.appendEvent('run-1', 'approval');
    await store.appendEvent('run-1', 'tool');
    await store.transition('run-1', 'completed');
    const task = store.get('run-1');
    assert.equal(task.state, 'completed');
    assert.equal(task.nativeSession, 'native-session-2');
    assert.deepEqual(task.events.map(event => event.kind), ['queued','analyzing','running','session','approval','tool','completed']);
    const saved = fs.readFileSync(temp.file, 'utf8');
    assert.equal(saved.includes('PRIVATE_PROMPT_SENTINEL'), false);
    assert.equal(saved.includes('PRIVATE_DELTA_SENTINEL'), false);
    assert.equal(saved.includes('PRIVATE'), false);
    assert.equal(fs.statSync(temp.file).mode & 0o077, 0);
  } finally { temp.cleanup(); }
});

test('task-store reload whitelists metadata and discards injected prompt and event payload fields', () => {
  const temp = tempStore();
  try {
    fs.writeFileSync(temp.file, JSON.stringify({
      schemaVersion: 1,
      tasks: [{
        runId: 'run-safe', sessionId: 'chat-safe', provider: 'opencode', memberId: 'member-safe',
        state: 'completed', createdAt: 1, updatedAt: 2, prompt: 'DO NOT KEEP THIS PROMPT',
        events: [{ kind: 'tool', at: 2, args: { token: 'DO NOT KEEP THIS TOKEN' }, text: 'private delta' }],
        recovery: null,
      }],
    }));
    const store = new TaskStore(temp.file);
    const task = store.get('run-safe');
    assert.equal('prompt' in task, false);
    assert.equal('text' in task.events[0], false);
    assert.equal('args' in task.events[0], false);
    const saved = fs.readFileSync(temp.file, 'utf8');
    assert.equal(saved.includes('DO NOT KEEP THIS PROMPT'), false);
    assert.equal(saved.includes('DO NOT KEEP THIS TOKEN'), false);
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
  const documents = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/DocumentStore.java'), 'utf8');
  assert.ok(bridge.includes('"task-store.cjs"'));
  assert.ok(engine.includes('"agents.tasks.list"'));
  assert.ok(engine.includes('"agents.tasks.get"'));
  assert.ok(service.includes('new TaskStore'));
  assert.ok(service.includes("taskStore.transition(runId,'analyzing')"));
  assert.ok(service.includes("taskStore.transition(runId,'completed'"));
  assert.ok(service.includes("taskStore.transition(id,'cancelling')"));
  assert.ok(service.includes("case 'agents.tasks.list'"));
  assert.ok(html.includes('data-settings-tab="tasks"'));
  assert.ok(html.includes('tasks-ui.js'));
  assert.ok(app.includes("window.MobileCodexTasks?.init"));
  assert.ok(ui.includes("call('agents.tasks.list'"));
  assert.ok(ui.includes("call('recovery.preview', { id: entry.id }"));
  assert.ok(ui.includes("call('recovery.restore', { id: entry.id }"));
  assert.ok(ui.includes("if (!confirm(t('현재 파일을 변경 전 사본으로 복원할까요? 이 작업은 현재 내용을 덮어씁니다.'))) return;"));
  assert.ok(ui.includes("call('recovery.list', { taskId: task.runId }"));
  assert.ok(documents.includes('backup(Mutation m, String mime, String taskId)'));
  assert.ok(documents.includes('"taskId", taskId == null ? "" : taskId'));
  assert.ok(engine.includes('documents.commit(documents.prepare(tool,args),lease.optString("runId"))'));
  assert.ok(engine.includes('documents.recoveryList(args.optString("taskId"))'));
  assert.ok(!ui.includes('promptText'));
});

test('task history UI has English coverage for states and recovery messages', () => {
  const root = path.join(__dirname, '../app/src/main/assets');
  const ui = fs.readFileSync(path.join(root, 'web/tasks-ui.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'translations-en.json'), 'utf8'));
  const translationSource = fs.readFileSync(path.join(root, 'web/translations.js'), 'utf8');
  const start = translationSource.indexOf('window.MobileCodexEnglish');
  const open = translationSource.indexOf('{', start), close = translationSource.lastIndexOf('}');
  const webCatalog = JSON.parse(translationSource.slice(open, close + 1));
  assert.deepEqual(webCatalog, catalog);
  const keys = [
    '대기 중','분석 중','계획 중','승인 대기','실행 중','테스트 중','취소 중','복구 필요','완료','실패','취소됨',
    '저장된 작업 기록이 없습니다.','프로젝트 정보 없음','이벤트',
    '공급자 세션을 수동으로 이어갈 수 있는지 확인하세요.',
    '원격 세션은 복구할 수 없으며, 새 요청에 필요한 문맥만 확인할 수 있습니다.',
    '마지막 오류','공급자 세션 ID','공급자 세션 ID 없음','작업 기록을 불러오는 중…','작업 기록 업데이트 완료','손상된 이전 작업 기록을 별도 보관했습니다.','이 작업의 복구 사본 확인','같은 프로젝트를 선택했는지 확인하세요. 이 작업에 연결된 파일 복구 사본이 없습니다.',
    '미리 보기','변경 전 사본','현재 파일','파일이 존재하지 않습니다.','이 사본으로 복원',
    '현재 파일을 변경 전 사본으로 복원할까요? 이 작업은 현재 내용을 덮어씁니다.','복구 사본을 적용했습니다.',
  ];
  for (const key of keys) assert.ok(catalog[key], 'Missing task translation: ' + key);
  assert.ok(html.includes('작업 기록 및 복구'));
  assert.ok(ui.includes("call('agents.tasks.list'"));
});

test('task store preserves corrupt and unsupported history while allowing safe startup', () => {
  const temp = tempStore();
  try {
    fs.writeFileSync(temp.file, '{bad');
    const corrupt = new TaskStore(temp.file);
    assert.match(corrupt.recoveryWarning, /unreadable/);
    assert.equal(corrupt.list().length, 0);
    assert.ok(fs.readdirSync(temp.directory).some(name => name.startsWith('tasks.json.corrupt-')));
    fs.writeFileSync(temp.file, JSON.stringify({ schemaVersion: 99, tasks: [] }));
    const unsupported = new TaskStore(temp.file);
    assert.match(unsupported.recoveryWarning, /unsupported schema/);
    assert.ok(fs.readdirSync(temp.directory).filter(name => name.startsWith('tasks.json.corrupt-')).length >= 2);
  } finally { temp.cleanup(); }
});



test('oversized task history is archived without reading it into memory', () => {
  const temp = tempStore();
  try {
    fs.writeFileSync(temp.file, Buffer.alloc(5 * 1024 * 1024, 0x61));
    const store = new TaskStore(temp.file);
    assert.match(store.recoveryWarning, /safe read-size limit/);
    assert.equal(store.list().length, 0);
    const archive = fs.readdirSync(temp.directory).find(name => name.startsWith('tasks.json.corrupt-'));
    assert.ok(archive, 'oversized original history must be preserved');
    assert.equal(fs.statSync(path.join(temp.directory, archive)).size, 5 * 1024 * 1024);
    assert.ok(fs.statSync(temp.file).size < 1024);
  } finally { temp.cleanup(); }
});


test('interrupted task recovery never calls a provider or replays a turn', async () => {
  const temp = tempStore();
  let providerRunCalls = 0;
  const provider = { run: async () => { providerRunCalls++; throw new Error('replay must never run'); } };
  try {
    const first = new TaskStore(temp.file);
    await first.create({ runId: 'run-no-replay', provider: 'opencode', prompt: 'DO NOT REPLAY' });
    await first.transition('run-no-replay', 'analyzing');
    await first.transition('run-no-replay', 'running');
    const restarted = new TaskStore(temp.file);
    assert.equal(restarted.get('run-no-replay').state, 'recovering');
    assert.equal(restarted.get('run-no-replay').recovery.autoReplay, false);
    assert.match(restarted.get('run-no-replay').recovery.message, /No action was replayed/);
    assert.equal(providerRunCalls, 0);
    // Recovery is deliberately metadata-only: the recovery method has no provider
    // reference or invocation path that could call provider.run().
    const source = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/rooms/task-store.cjs'), 'utf8');
    const start = source.indexOf('_recoverInterrupted()');
    const end = source.indexOf('\n  async create(', start);
    assert.ok(start >= 0 && end > start);
    assert.doesNotMatch(source.slice(start, end), /provider\s*\.\s*run\s*\(/);
    await assert.doesNotReject(async () => restarted.list());
    assert.equal(providerRunCalls, 0);
  } finally { temp.cleanup(); }
});

test('recovery export revalidates the active project scope after the document picker returns', () => {
  const source = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app/DocumentStore.java'), 'utf8');
  const start = source.indexOf('public synchronized void exportRecovery(String id, Uri destination)');
  const end = source.indexOf('\n    }', start);
  assert.ok(start >= 0 && end > start, 'exportRecovery method must exist');
  const method = source.slice(start, end);
  assert.ok(method.includes('JSONObject meta = recoveryMetadata(id);'),
    'export must re-check the currently selected workspace before reading a backup');
  assert.ok(!method.includes('parse(dev.mobilecodex.app.core.Utf8Files.read(new File(backups, id + ".json").toPath()))'),
    'export must not bypass recovery metadata scope validation');
});
