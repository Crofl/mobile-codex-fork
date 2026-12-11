'use strict';
const { AcpTransport } = require('./acp-transport.cjs');

const ACP_VERSION = 2;
const CLIENT_INFO = Object.freeze({ name: 'mobile-codex', title: 'Mobile Codex', version: '0.1.0' });

function textFromUpdate(update) {
  if (!update || typeof update !== 'object') return '';
  const content = update.content;
  if (update.sessionUpdate === 'agent_message_chunk' && content?.type === 'text') return content.text || '';
  if (update.sessionUpdate === 'agent_message' && Array.isArray(content)) {
    return content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('');
  }
  return '';
}

/**
 * ACP client lifecycle. It deliberately does not launch a process or expose workspace tools:
 * the Android host must supply a permission-gated MCP bridge before a provider is enabled.
 */
class AcpClient {
  constructor(child, { onEvent, onPermission, onError, cwd, mcpServers = [], info = CLIENT_INFO, protocolVersion = ACP_VERSION, clientCapabilities = {} } = {}) {
    this.child = child;
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.onPermission = typeof onPermission === 'function' ? onPermission : async () => null;
    this.onError = typeof onError === 'function' ? onError : () => {};
    this.cwd = cwd || '/workspace';
    this.mcpServers = Array.isArray(mcpServers) ? mcpServers : [];
    this.info = info;
    this.clientCapabilities = clientCapabilities && typeof clientCapabilities === 'object' && !Array.isArray(clientCapabilities) ? clientCapabilities : {};
    if (![1, 2].includes(protocolVersion)) throw new TypeError('Unsupported ACP protocol version');
    this.protocolVersion = protocolVersion;
    this.transport = new AcpTransport(child, {
      onNotification: (method, params) => this._notification(method, params),
      onRequest: (method, params, id) => this._request(method, params, id),
      onError: error => { this._failTurn(error); this.onError(error); },
    });
    this.initialized = false;
    this.closed = false;
    this.capabilities = {};
    this.sessionId = '';
    this.pendingSessionCreate = false;
    this.pendingSessionUpdates = [];
    this.turn = null;
    this.permissionQueue = Promise.resolve();
  }

  _initializeParams(version) {
    return version === 2
      ? { protocolVersion: 2, capabilities: {}, info: this.info }
      : { protocolVersion: 1, clientCapabilities: this.clientCapabilities, clientInfo: { name: this.info.name, version: this.info.version } };
  }

  async initialize() {
    if (this.initialized) return this.capabilities;
    const requested = this.protocolVersion;
    let result;
    result = await this.transport.request('initialize', this._initializeParams(requested));

    if (result?.protocolVersion === 1 && requested === 2) {
      // Legacy agents can select v1 in response to a v2 request. Re-initialize
      // before any session method so v1-only client capabilities are negotiated.
      result = await this.transport.request('initialize', this._initializeParams(1));
    }
    if (!result || ![1, 2].includes(result.protocolVersion) || result.protocolVersion > requested) {
      throw new Error('ACP agent negotiated an unsupported protocol version');
    }
    this.protocolVersion = result.protocolVersion;
    this.capabilities = this.protocolVersion === 2 ? (result.capabilities || {}) : (result.agentCapabilities || {});
    this.authMethods = Array.isArray(result.authMethods) ? result.authMethods : [];
    this.initialized = true;
    return this.capabilities;
  }

  async createSession({ cwd = this.cwd, mcpServers = this.mcpServers } = {}) {
    await this.initialize();
    if (this.sessionId) throw new Error('ACP session already exists');
    if (typeof cwd !== 'string' || !cwd.startsWith('/')) throw new Error('ACP working directory must be absolute');
    if (!Array.isArray(mcpServers)) throw new TypeError('ACP MCP server list must be an array');
    this.pendingSessionCreate = true;
    this.pendingSessionUpdates = [];
    try {
      const result = await this.transport.request('session/new', { cwd, mcpServers });
      if (typeof result?.sessionId !== 'string' || !result.sessionId) throw new Error('ACP agent returned no session ID');
      this.sessionId = result.sessionId;
      const buffered = this.pendingSessionUpdates;
      this.pendingSessionUpdates = [];
      this.pendingSessionCreate = false;
      this.onEvent({ kind: 'session', id: this.sessionId });
      for (const notification of buffered) {
        if (notification.sessionId === this.sessionId) this._applyUpdate(notification.update);
      }
      return result;
    } catch (error) {
      this.pendingSessionCreate = false;
      this.pendingSessionUpdates = [];
      throw error;
    }
  }

  async resumeSession(sessionId, { cwd = this.cwd, mcpServers = this.mcpServers } = {}) {
    await this.initialize();
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('ACP session ID is required');
    let method = 'session/resume';
    if (this.protocolVersion === 1) {
      if (this.capabilities.sessionCapabilities?.resume) method = 'session/resume';
      else if (this.capabilities.loadSession === true) method = 'session/load';
      else throw new Error('ACP agent does not advertise session resume or load');
    } else if (!this.capabilities.session) throw new Error('ACP agent does not advertise session support');
    const previousSessionId = this.sessionId;
    this.sessionId = sessionId;
    try {
      const result = await this.transport.request(method, { sessionId, cwd, mcpServers });
      this.onEvent({ kind: 'session', id: sessionId });
      return result;
    } catch (error) {
      this.sessionId = previousSessionId;
      throw error;
    }
  }

  async prompt(text, { signal, images = [] } = {}) {
    if (!this.initialized || !this.sessionId) throw new Error('ACP session is not ready');
    if (typeof text !== 'string' || !text.trim()) throw new Error('ACP prompt is empty');
    if (!Array.isArray(images) || images.length > 6 || images.some(image =>
      !['image/png', 'image/jpeg', 'image/webp'].includes(image?.mime) ||
      typeof image.data !== 'string' || !image.data || image.data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data))) {
      throw new TypeError('ACP image attachments are invalid');
    }
    if (images.reduce((total, image) => total + image.data.length, 0) > 1024 * 1024 + 24) {
      throw new RangeError('ACP image attachments exceed the size limit');
    }
    if (this.turn) throw new Error('ACP session already has an active turn');
    if (signal?.aborted) throw new Error('ACP turn was cancelled');
    const turn = { resolve: null, reject: null, accepted: false, idle: false, settled: false, signal, abort: null };
    const completed = new Promise((resolve, reject) => { turn.resolve = resolve; turn.reject = reject; });
    this.turn = turn;
    if (signal) {
      turn.abort = () => {
        this.cancel().catch(error => this.onError(error));
        this._finishTurn(new Error('ACP turn was cancelled'));
      };
      signal.addEventListener('abort', turn.abort, { once: true });
    }
    try {
      const response = await this.transport.request('session/prompt', {
        sessionId: this.sessionId,
        prompt: [{ type: 'text', text }, ...images.map(image => ({ type: 'image', mimeType: image.mime, data: image.data }))],
      }, { timeoutMs: 600000, signal });
      if (this.protocolVersion === 1) {
        turn.stopReason = response?.stopReason || '';
        turn.accepted = true;
        this._finishTurn();
      } else {
        if (typeof response?.messageId !== 'string' || !response.messageId) throw new Error('ACP agent did not acknowledge the inserted user message');
        turn.messageId = response.messageId;
        turn.accepted = true;
        this.onEvent({ kind: 'status', status: 'working' });
        // Some implementations can emit the idle state before the prompt response.
        if (turn.idle) {
          if (turn.stopReason === 'error') throw new Error(turn.error?.message || turn.error?.data?.message || 'ACP agent reported a turn failure');
          this._finishTurn();
        }
      }
    } catch (error) {
      this._finishTurn(error);
    }
    return completed;
  }

  async setConfigOption(configId, value) {
    if (!this.sessionId || typeof configId !== 'string' || !configId || typeof value !== 'string' || !value) {
      throw new TypeError('ACP session config option is invalid');
    }
    return this.transport.request('session/set_config_option', {
      sessionId: this.sessionId, configId, value,
    });
  }

  async cancel() {
    if (!this.sessionId || !this.turn) return { ok: true };
    this.transport.notify('session/cancel', { sessionId: this.sessionId });
    return { ok: true };
  }

  async closeSession() {
    if (!this.sessionId || !this.initialized) return;
    if (this.protocolVersion === 1 && !this.capabilities.sessionCapabilities?.close) {
      this.sessionId = '';
      return;
    }
    const id = this.sessionId;
    try { await this.transport.request('session/close', { sessionId: id }, { timeoutMs: 10000 }); }
    catch (error) { this.onError(error); }
    finally { if (this.sessionId === id) this.sessionId = ''; }
  }

  _notification(method, params) {
    if (method !== 'session/update') return;
    if (params?.sessionId !== this.sessionId) {
      if (this.pendingSessionCreate && typeof params?.sessionId === 'string' && this.pendingSessionUpdates.length < 256) {
        this.pendingSessionUpdates.push(params);
      }
      return;
    }
    this._applyUpdate(params.update);
  }

  _applyUpdate(update) {
    update = update || {};
    const text = textFromUpdate(update);
    if (text) this.onEvent({ kind: 'delta', text });
    if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update' || update.sessionUpdate === 'tool_call_content_chunk') {
      this.onEvent({ kind: 'status', status: 'working', tool: update });
    }
    if (update.sessionUpdate === 'agent_thought_chunk') {
      this.onEvent({ kind: 'status', status: 'thinking' });
    }
    if (update.sessionUpdate === 'current_mode_update' || update.sessionUpdate === 'config_option_update') {
      this.onEvent({ kind: 'status', status: 'working' });
    }
    if (update.sessionUpdate === 'state_update' && update.state === 'idle') {
      if (this.turn) {
        this.turn.idle = true;
        this.turn.stopReason = update.stopReason || '';
        this.turn.error = update.error || null;
        if (this.turn.accepted) {
          if (update.stopReason === 'error') {
            const detail = update.error?.message || update.error?.data?.message || 'ACP agent reported a turn failure';
            this._finishTurn(new Error(detail));
          } else this._finishTurn();
        }
      }
    }
  }

  async _request(method, params) {
    if (method !== 'session/request_permission') throw Object.assign(new Error('Unsupported ACP client method: ' + method), { code: -32601 });
    if (params?.sessionId !== this.sessionId || !Array.isArray(params?.options)) {
      throw Object.assign(new Error('Invalid ACP permission request'), { code: -32602 });
    }
    // Serialize permission UI so Android never receives overlapping dialogs for one agent.
    const task = this.permissionQueue.then(async () => {
      const selected = await this.onPermission({
        sessionId: params.sessionId,
        toolCall: params.toolCall,
        options: params.options.map(option => ({ optionId: option.optionId, name: option.name, kind: option.kind })),
      });
      if (selected && params.options.some(option => option.optionId === selected)) {
        return { outcome: 'selected', optionId: selected };
      }
      return { outcome: 'cancelled' };
    });
    this.permissionQueue = task.catch(() => {});
    return task;
  }

  _finishTurn(error) {
    const turn = this.turn;
    if (!turn || turn.settled) return;
    turn.settled = true;
    this.turn = null;
    if (turn.signal && turn.abort) turn.signal.removeEventListener('abort', turn.abort);
    if (error) turn.reject(error);
    else turn.resolve({ text: '', sessionId: this.sessionId, stopReason: turn.stopReason || '' });
  }

  _failTurn(error) { this._finishTurn(error instanceof Error ? error : new Error(String(error))); }

  async dispose() {
    if (this.closed) return;
    this.closed = true;
    this._failTurn(new Error('ACP client disposed'));
    await this.closeSession();
    this.transport.close();
  }
}

module.exports = { AcpClient, ACP_VERSION, textFromUpdate };
