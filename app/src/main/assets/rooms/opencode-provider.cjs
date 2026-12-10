'use strict';

const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { CliProvider, terminate } = require('./providers.cjs');
const { buildOpenCodeMobileMcpServer, createOpenCodeAcpClient } = require('./opencode-acp.cjs');

/**
 * OpenCode is deliberately opt-in until the PRoot/ARM64 runtime passes device acceptance.
 * All project/phone operations remain behind the existing mobile MCP relay and Android host.
 */
class OpenCodeProvider extends CliProvider {
  constructor(options, providerId = 'opencode') {
    super(providerId, options);
    this.providerId = providerId;
    this.permissionHandler = typeof options.permissionHandler === 'function' ? options.permissionHandler : async (request, turn) => {
      if (!turn || turn.signal?.aborted || !Array.isArray(request?.options)) return null;
      // ACP only grants a one-time opportunity to invoke the private Mobile MCP server.
      // The relay independently enforces room mode and asks Android for approval before
      // every mutating operation. Asking here as well would show duplicate approval dialogs.
      const allow = request.options.find(option => option.kind === 'allow_once');
      const reject = request.options.find(option => option.kind === 'reject_once');
      if (!allow || !reject) return null;
      return allow.optionId;
    };
    this.cap = {
      ...this.cap,
      name: providerId === 'copilot' ? 'GitHub Copilot' : 'OpenCode',
      resume: true,
      streaming: true,
      approval: 'mobile-mcp',
      nativeApproval: false,
    };
  }

  async run(input) {
    const { room, member, signal } = input;
    const key = room.id + '-' + member.id;
    const signatureFor = sessionId => JSON.stringify([room.mode, room.projectKey, member.model, member.approvalMode || 'ask', sessionId]);
    const signature = signatureFor(member.session.id);
    let session = this.sessions.get(key);

    if (session?.ending || session?.turn?.signal.aborted) {
      await this.end(session);
      session = null;
    }
    if (session?.turn) throw new Error('이 참가자가 이미 답하고 있습니다. 먼저 중지해 주세요.');
    if (session && (session.signature !== signature || session.child.exitCode !== null || session.child.signalCode)) {
      await this.end(session);
      session = null;
    }

    if (!session) {
      if (this.sessions.size >= 2) {
        const idle = [...this.sessions.values()].find(value => !value.turn);
        if (idle) await this.end(idle);
      }
      session = {
        key, signature, turn: null, context: input, nativeAutoReview: false,
        token: randomBytes(32).toString('hex'), server: null, child: null, client: null,
      };
      session.server = http.createServer((req, res) => this.mcp(session, req, res));
      await new Promise((resolve, reject) => {
        session.server.once('error', reject);
        session.server.listen(0, '127.0.0.1', resolve);
      });

      try {
        session.child = await this.launch('acp', {
          mcp: { port: session.server.address().port, token: session.token },
        }, key);
        session.client = createOpenCodeAcpClient(session.child, {
          cwd: '/workspace',
          mcpServers: room.mode === 'chat' ? [] : [buildOpenCodeMobileMcpServer()],
          onEvent: event => {
            const turn = session.turn;
            if (!turn || turn.signal.aborted) return;
            if (event.kind === 'delta' || event.kind === 'status') turn.event(event);
          },
          // OpenCode's own tools are hard-denied in its private config. The only exposed
          // tools are mobile MCP tools, whose calls are checked again by this.mcp().
          onPermission: request => this.permissionHandler(request, session.turn),
        });
        session.child.stderr.resume();
        session.child.once('close', () => {
          session.server.close();
          if (this.sessions.get(key) === session) this.sessions.delete(key);
        });

        await session.client.initialize();
        if (member.session.id) await session.client.resumeSession(member.session.id);
        else await session.client.createSession();
        if (member.model && !(this.providerId === 'copilot' && member.model === 'account-default')) await session.client.setConfigOption('model', member.model);
        session.signature = signatureFor(session.client.sessionId);
        this.sessions.set(key, session);
        input.event({ kind: 'session', id: session.client.sessionId });
      } catch (error) {
        await this.end(session);
        throw error;
      }
    }

    if (signal.aborted) {
      await this.end(session);
      throw new Error('발언이 중지되었습니다.');
    }

    session.context = input;
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        session.turn = null;
        if (error) {
          this.end(session).then(confirmed => {
            error.terminationConfirmed = confirmed === true;
            reject(error);
          }, () => reject(error));
        } else {
          session.idleTimer = setTimeout(() => this.end(session), 300000).unref();
          resolve(value);
        }
      };
      const cancel = () => finish(new Error('발언이 중지되었습니다.'));
      const timer = setTimeout(() => finish(new Error('OpenCode response timed out after 10 minutes.')), 600000);
      session.turn = {
        ...input,
        approve: input.approve,
        event: input.event,
        signal,
      };
      signal.addEventListener('abort', cancel, { once: true });
      session.client.prompt(input.prompt, { signal, images: input.images || [] })
        .then(result => finish(null, { text: result.text || '', sessionId: result.sessionId || session.client.sessionId }))
        .catch(error => finish(error));
    });
  }

  async end(session) {
    if (!session) return true;
    if (session.ending) return session.ending;
    clearTimeout(session.idleTimer);
    session.ending = (async () => {
      try { await session.client?.dispose(); } catch {}
      const confirmed = await terminate(session.child);
      session.server?.close();
      if (this.sessions.get(session.key) === session) this.sessions.delete(session.key);
      return confirmed;
    })();
    return session.ending;
  }
}

module.exports = { OpenCodeProvider };
