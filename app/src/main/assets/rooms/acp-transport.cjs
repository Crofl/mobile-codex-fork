'use strict';
// ACP stdio transport: one UTF-8 JSON-RPC message per line (NDJSON).
// Protocol semantics live above this layer; stderr is deliberately never parsed as protocol data.
const { StringDecoder } = require('node:string_decoder');

const DEFAULT_MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 120000;

class AcpTransport {
  constructor(child, { onRequest, onNotification, onError, maxMessageBytes = DEFAULT_MAX_MESSAGE_BYTES,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}) {
    if (!child?.stdin || !child?.stdout) throw new TypeError('ACP child must expose stdin and stdout');
    if (!Number.isSafeInteger(maxMessageBytes) || maxMessageBytes < 1024) throw new TypeError('Invalid ACP message limit');
    this.child = child;
    this.onRequest = typeof onRequest === 'function' ? onRequest : null;
    this.onNotification = typeof onNotification === 'function' ? onNotification : null;
    this.onError = typeof onError === 'function' ? onError : () => {};
    this.maxMessageBytes = maxMessageBytes;
    this.requestTimeoutMs = requestTimeoutMs;
    this.decoder = new StringDecoder('utf8');
    this.pendingText = '';
    this.pending = new Map();
    this.nextId = 0;
    this.closed = false;
    this.failure = null;
    child.stdout.on('data', chunk => this._data(chunk));
    child.stdout.on('end', () => this._end());
    child.on('error', error => this._fail(error));
    child.on('close', (code, signal) => this._fail(new Error('ACP agent exited (' + (signal || code) + ')')));
  }

  _write(message) {
    if (this.closed) throw this.failure || new Error('ACP connection is closed');
    const line = JSON.stringify(message);
    if (Buffer.byteLength(line, 'utf8') > this.maxMessageBytes) throw new Error('ACP message exceeds size limit');
    this.child.stdin.write(line + '\n');
  }

  request(method, params = {}, options = {}) {
    if (typeof method !== 'string' || !method.trim()) return Promise.reject(new TypeError('ACP method is required'));
    if (this.closed) return Promise.reject(this.failure || new Error('ACP connection is closed'));
    const id = 'mobile-acp-' + (++this.nextId);
    const timeoutMs = options.timeoutMs ?? this.requestTimeoutMs;
    const signal = options.signal;
    return new Promise((resolve, reject) => {
      let timer = null;
      let abort = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        if (signal && abort) signal.removeEventListener('abort', abort);
      };
      const fail = error => {
        if (!this.pending.delete(id)) return;
        cleanup();
        reject(error);
      };
      abort = () => fail(new Error('ACP request cancelled: ' + method));
      if (signal?.aborted) {
        reject(new Error('ACP request cancelled: ' + method));
        return;
      }
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => fail(new Error('ACP request timed out: ' + method)), timeoutMs);
      }
      this.pending.set(id, { resolve, reject, timer, method, cleanup });
      if (signal) signal.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      try { this._write({ jsonrpc: '2.0', id, method, params }); }
      catch (error) { fail(error); }
    });
  }

  notify(method, params = {}) {
    if (typeof method !== 'string' || !method.trim()) throw new TypeError('ACP method is required');
    this._write({ jsonrpc: '2.0', method, params });
  }

  respond(id, result = {}) { this._write({ jsonrpc: '2.0', id, result }); }
  reject(id, code, message, data) {
    const error = { code: Number.isInteger(code) ? code : -32603, message: String(message || 'ACP request failed') };
    if (data !== undefined) error.data = data;
    this._write({ jsonrpc: '2.0', id, error });
  }

  _data(chunk) {
    if (this.closed) return;
    this.pendingText += this.decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (Buffer.byteLength(this.pendingText, 'utf8') > this.maxMessageBytes && !this.pendingText.includes('\n')) {
      this._fail(new Error('ACP frame exceeds size limit')); return;
    }
    let at;
    while ((at = this.pendingText.indexOf('\n')) >= 0) {
      const line = this.pendingText.slice(0, at).replace(/\r$/, '');
      this.pendingText = this.pendingText.slice(at + 1);
      if (!line.trim()) continue;
      if (Buffer.byteLength(line, 'utf8') > this.maxMessageBytes) { this._fail(new Error('ACP frame exceeds size limit')); return; }
      let message;
      try { message = JSON.parse(line); }
      catch { this._fail(new Error('ACP agent sent malformed JSON')); return; }
      if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
        this._fail(new Error('ACP agent sent an invalid JSON-RPC message')); return;
      }
      this._message(message);
      if (this.closed) return;
    }
    if (Buffer.byteLength(this.pendingText, 'utf8') > this.maxMessageBytes) this._fail(new Error('ACP frame exceeds size limit'));
  }

  _message(message) {
    if (Object.prototype.hasOwnProperty.call(message, 'method')) {
      if (typeof message.method !== 'string' || !message.method || message.id === null) {
        this._fail(new Error('ACP agent sent an invalid request')); return;
      }
      if (Object.prototype.hasOwnProperty.call(message, 'id')) {
        if (typeof message.id !== 'string' && !Number.isSafeInteger(message.id)) {
          this._fail(new Error('ACP request id is invalid')); return;
        }
        Promise.resolve().then(() => {
          if (!this.onRequest) { this.reject(message.id, -32601, 'Method not found'); return; }
          return this.onRequest(message.method, message.params ?? {}, message.id);
        }).then(result => {
          if (result !== undefined && !this.closed) this.respond(message.id, result);
        }).catch(error => {
          if (!this.closed) this.reject(message.id, Number.isInteger(error?.code) ? error.code : -32603, error?.message || 'ACP request failed');
        });
      } else if (this.onNotification) {
        try { this.onNotification(message.method, message.params ?? {}); }
        catch (error) { this._report(error); }
      }
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(message, 'id') || message.id === null) {
      this._fail(new Error('ACP agent sent an invalid response')); return;
    }
    const key = String(message.id), pending = this.pending.get(key);
    if (!pending) return; // Late response to a timed-out request.
    this.pending.delete(key);
    pending.cleanup?.();
    if (message.error && typeof message.error === 'object') {
      const error = new Error(String(message.error.message || 'ACP request failed'));
      error.code = message.error.code;
      error.data = message.error.data;
      pending.reject(error);
    } else if (Object.prototype.hasOwnProperty.call(message, 'result')) pending.resolve(message.result);
    else pending.reject(new Error('ACP response has neither result nor error'));
  }

  _end() {
    const tail = this.decoder.end();
    if (tail) this.pendingText += tail;
    if (this.pendingText.trim()) this._fail(new Error('ACP stream ended with an incomplete frame'));
    else this._fail(new Error('ACP agent closed its output'));
  }

  _report(error) { try { this.onError(error); } catch {} }

  _fail(error) {
    if (this.closed) return;
    this.closed = true;
    this.failure = error instanceof Error ? error : new Error(String(error));
    for (const item of this.pending.values()) {
      item.cleanup?.();
      item.reject(this.failure);
    }
    this.pending.clear();
    this._report(this.failure);
  }

  close() {
    if (this.closed) return;
    // ACP shutdown is initiated by closing the client's stdin.
    try { this.child.stdin.end(); } catch {}
    this._fail(new Error('ACP connection closed by client'));
  }
}

module.exports = { AcpTransport, DEFAULT_MAX_MESSAGE_BYTES, DEFAULT_REQUEST_TIMEOUT_MS };
