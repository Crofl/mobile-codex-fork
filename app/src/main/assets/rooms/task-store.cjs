'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { redact } = require('./redact.cjs');

// Bound corrupted or externally modified app-private history before allocating its contents.
const MAX_STORE_BYTES = 4 * 1024 * 1024;

const TASK_STATES = Object.freeze([
  'queued', 'analyzing', 'planning', 'awaiting_approval', 'running', 'testing',
  'cancelling', 'recovering', 'completed', 'failed', 'cancelled',
]);
const ACTIVE_STATES = new Set(['queued', 'analyzing', 'planning', 'awaiting_approval', 'running', 'testing', 'cancelling']);
const TERMINAL_STATES = new Set(['completed', 'failed', 'cancelled']);
const TRANSITIONS = Object.freeze({
  queued: ['analyzing', 'running', 'failed', 'cancelled', 'cancelling'],
  analyzing: ['planning', 'awaiting_approval', 'running', 'failed', 'cancelled', 'cancelling', 'recovering'],
  planning: ['awaiting_approval', 'running', 'failed', 'cancelled', 'cancelling', 'recovering'],
  awaiting_approval: ['running', 'failed', 'cancelled', 'cancelling', 'recovering'],
  running: ['planning', 'awaiting_approval', 'testing', 'completed', 'failed', 'cancelled', 'cancelling', 'recovering'],
  testing: ['running', 'completed', 'failed', 'cancelled', 'cancelling', 'recovering'],
  cancelling: ['cancelled', 'failed'],
  recovering: ['running', 'failed', 'cancelled'],
  completed: [], failed: [], cancelled: [],
});

class TaskStoreError extends Error {
  constructor(code, message) { super(message); this.name = 'TaskStoreError'; this.code = code; }
}

class TaskStore {
  constructor(file, { clock = () => Date.now(), maxRecords = 200 } = {}) {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw new TypeError('Task store path must be absolute');
    this.file = file;
    this.clock = clock;
    this.maxRecords = Math.max(50, Math.min(1000, Number(maxRecords) || 200));
    this.queue = Promise.resolve();
    this.recoveryWarning = '';
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    try { this.records = this._read(); }
    catch (error) {
      this.records = [];
      this.recoveryWarning = String(error?.message || error).slice(0, 300);
      if (fs.existsSync(this.file)) {
        const archive = this.file + '.corrupt-' + this.clock() + '-' + crypto.randomUUID();
        try { fs.renameSync(this.file, archive); }
        catch { throw new TaskStoreError('task-store-archive', 'The damaged task history could not be preserved.'); }
      }
      this._write();
    }
    // Rewrite the allowlisted schema on every startup so unknown or legacy fields
    // (including prompt/tool payloads) are removed from persistent storage.
    this._write();
    this._recoverInterrupted();
  }

  _read() {
    if (!fs.existsSync(this.file)) return [];
    let value;
    let size;
    try { size = fs.statSync(this.file).size; }
    catch { throw new TaskStoreError('task-store-corrupt', 'The task recovery store is unreadable.'); }
    if (size > MAX_STORE_BYTES)
      throw new TaskStoreError('task-store-too-large', 'The task recovery store exceeds the safe read-size limit.');
    try { value = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
    catch { throw new TaskStoreError('task-store-corrupt', 'The task recovery store is unreadable.'); }
    if (!value || value.schemaVersion !== 1 || !Array.isArray(value.tasks))
      throw new TaskStoreError('task-store-corrupt', 'The task recovery store has an unsupported schema.');
    return value.tasks.filter(task => task && typeof task.runId === 'string'
      && /^[A-Za-z0-9-]{1,64}$/.test(task.runId) && TASK_STATES.includes(task.state)).map(task => ({
        schemaVersion: 1,
        runId: task.runId,
        sessionId: String(task.sessionId || '').slice(0, 80),
        provider: String(task.provider || '').slice(0, 48),
        memberId: String(task.memberId || '').slice(0, 80),
        projectKey: String(task.projectKey || '').slice(0, 160),
        mode: ['chat', 'read', 'write'].includes(task.mode) ? task.mode : 'chat',
        nativeSession: String(task.nativeSession || '').slice(0, 160),
        resumeSupported: task.resumeSupported === true,
        state: task.state,
        createdAt: Number.isFinite(task.createdAt) ? task.createdAt : this.clock(),
        updatedAt: Number.isFinite(task.updatedAt) ? task.updatedAt : this.clock(),
        events: Array.isArray(task.events) ? task.events.filter(event => event && ['queued','analyzing','planning','awaiting_approval','running','testing','cancelling','recovering','completed','failed','cancelled','tool','approval','session','status','recovered'].includes(event.kind))
          .slice(-100).map(event => ({ kind: event.kind, at: Number.isFinite(event.at) ? event.at : this.clock() })) : [],
        error: typeof task.error === 'string' ? redact(task.error).slice(0, 600) : '',
        recovery: task.recovery && typeof task.recovery === 'object' ? {
          previousState: TASK_STATES.includes(task.recovery.previousState) ? task.recovery.previousState : '',
          resumeSupported: task.recovery.resumeSupported === true,
          autoReplay: false,
          mode: task.recovery.mode === 'remote-session-may-be-resumable' ? task.recovery.mode : 'context-only',
          message: redact(String(task.recovery.message || '')).slice(0, 300),
        } : null,
      }));
  }

  _write() {
    const temporary = this.file + '.tmp-' + process.pid + '-' + crypto.randomUUID();
    try {
      fs.writeFileSync(temporary, JSON.stringify({ schemaVersion: 1, tasks: this.records }), { encoding: 'utf8', mode: 0o600, flag: 'w' });
      fs.renameSync(temporary, this.file);
    } catch {
      try { fs.unlinkSync(temporary); } catch {}
      throw new TaskStoreError('task-store-write', 'The task recovery state could not be saved.');
    }
  }

  _mutate(operation) {
    const task = this.queue.then(operation);
    this.queue = task.catch(() => {});
    return task;
  }

  _recoverInterrupted() {
    let changed = false;
    for (const task of this.records) {
      if (!ACTIVE_STATES.has(task.state)) continue;
      const previousState = task.state;
      task.state = previousState === 'cancelling' ? 'cancelled' : 'recovering';
      task.recovery = {
        previousState,
        resumeSupported: task.resumeSupported === true && !!task.nativeSession,
        autoReplay: false,
        mode: task.resumeSupported === true && !!task.nativeSession ? 'remote-session-may-be-resumable' : 'context-only',
        message: 'The app or agent service stopped before this task completed. No action was replayed.',
      };
      task.updatedAt = this.clock();
      task.events = [...(task.events || []), { kind: 'recovered', at: task.updatedAt }].slice(-100);
      changed = true;
    }
    if (changed) this._write();
  }

  async create(input) {
    return this._mutate(() => {
      if (!input || typeof input.runId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(input.runId))
        throw new TaskStoreError('task-id-invalid', 'The task ID is invalid.');
      if (this.records.some(task => task.runId === input.runId))
        throw new TaskStoreError('task-exists', 'A task with this ID already exists.');
      const now = this.clock();
      const task = {
        schemaVersion: 1,
        runId: input.runId,
        sessionId: String(input.sessionId || '').slice(0, 80),
        provider: String(input.provider || '').slice(0, 48),
        memberId: String(input.memberId || '').slice(0, 80),
        projectKey: String(input.projectKey || '').slice(0, 160),
        mode: ['chat', 'read', 'write'].includes(input.mode) ? input.mode : 'chat',
        nativeSession: String(input.nativeSession || '').slice(0, 160),
        resumeSupported: input.resumeSupported === true,
        state: 'queued',
        createdAt: now,
        updatedAt: now,
        events: [{ kind: 'queued', at: now }],
        error: '',
        recovery: null,
      };
      this.records.push(task);
      this._trim();
      this._write();
      return this.get(task.runId);
    });
  }

  _trim() {
    if (this.records.length <= this.maxRecords) return;
    const excess = this.records.length - this.maxRecords;
    for (let index = 0; index < this.records.length && this.records.length > this.maxRecords;) {
      if (TERMINAL_STATES.has(this.records[index].state)) this.records.splice(index, 1);
      else index++;
    }
    if (this.records.length > this.maxRecords) throw new TaskStoreError('task-store-full', 'Too many active task records are stored.');
  }

  async transition(runId, nextState, patch = {}) {
    return this._mutate(() => {
      const task = this.records.find(item => item.runId === runId);
      if (!task) throw new TaskStoreError('task-not-found', 'Task record not found.');
      if (!TASK_STATES.includes(nextState) || !TRANSITIONS[task.state]?.includes(nextState))
        throw new TaskStoreError('task-transition-invalid', 'Invalid task state transition: ' + task.state + ' → ' + nextState);
      task.state = nextState;
      if (typeof patch.nativeSession === 'string') task.nativeSession = patch.nativeSession.slice(0, 160);
      if (typeof patch.error === 'string') task.error = redact(patch.error).slice(0, 600);
      if (patch.recovery && typeof patch.recovery === 'object') task.recovery = patch.recovery;
      task.updatedAt = this.clock();
      task.events = [...(task.events || []), { kind: nextState, at: task.updatedAt }].slice(-100);
      this._write();
      return this.get(runId);
    });
  }

  async updateSession(runId, nativeSession) {
    if (typeof nativeSession !== 'string' || nativeSession.length > 160) return false;
    return this._mutate(() => {
      const task = this.records.find(item => item.runId === runId);
      if (!task) return false;
      task.nativeSession = nativeSession;
      task.updatedAt = this.clock();
      this._write();
      return true;
    });
  }

  async appendEvent(runId, kind) {
    if (!['tool', 'approval', 'session', 'status'].includes(kind)) return false;
    return this._mutate(() => {
      const task = this.records.find(item => item.runId === runId);
      if (!task) return false;
      task.events = [...(task.events || []), { kind, at: this.clock() }].slice(-100);
      task.updatedAt = this.clock();
      this._write();
      return true;
    });
  }

  get(runId) {
    const task = this.records.find(item => item.runId === runId);
    return task ? JSON.parse(JSON.stringify(task)) : null;
  }

  list({ limit = 100 } = {}) {
    const count = Math.max(1, Math.min(200, Number(limit) || 100));
    return this.records.slice(-count).reverse().map(task => JSON.parse(JSON.stringify(task)));
  }
}

module.exports = { TaskStore, TaskStoreError, TASK_STATES, TRANSITIONS };
