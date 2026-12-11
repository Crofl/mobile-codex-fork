'use strict';

const { OpenCodeProvider } = require('./opencode-provider.cjs');
const { createOpenCodeAcpClient } = require('./opencode-acp.cjs');
const { terminate } = require('./providers.cjs');

/**
 * GitHub Copilot's official ACP server is preview software. Reuse the same
 * isolated MCP relay and Android permission boundary as OpenCode, but route
 * ACP permission requests through the active turn's explicit approval gate.
 */
class CopilotProvider extends OpenCodeProvider {
  constructor(options) {
    super({
      ...options,
      permissionHandler: async (request, turn) => {
        if (!turn || turn.signal?.aborted || typeof turn.approve !== 'function') return null;
        // A permission prompt is only actionable if ACP supplied an explicit allow
        // choice. Never show an approval dialog that could approve a deny-only call.
        // Android approves this exact tool call. Never return a session-wide or
        // persistent ACP grant, which could bypass the next Android approval dialog.
        const allowed = (request?.options || []).find(option => option.kind === 'allow_once');
        if (!allowed?.optionId) return null;
        const detail = JSON.stringify({
          toolCall: request?.toolCall || null,
          options: (request?.options || []).map(option => ({ name: option.name, kind: option.kind })),
        }).slice(0, 6000);
        const approved = await turn.approve('GitHub Copilot requests tool permission', detail);
        if (!approved || turn.signal?.aborted) return null;
        return allowed.optionId;
      },
    }, 'copilot');
    this.cap.name = 'GitHub Copilot';
    this.cap.models = [{ id: 'account-default', label: 'Copilot account default', efforts: [] }];
    this.cap.nativeApproval = true;
    this.cap.approval = 'android-approval';
    this.cap.approvalModes = ['ask'];
  }

  // The local marker records a successful OAuth flow, not current token validity.
  // Verify the official ACP session with the documented /usage command before
  // advertising the provider as ready. GitHub documents it as displaying session
  // metrics, but does not explicitly guarantee that it is model-free. Copilot remains
  // unavailable regardless until a hard $0 overage guard can be enforced.
  async probe() {
    await super.probe();
    if (this.cap.state !== 'ready') return this.cap;
    let child, client, timer;
    try {
      child = await this.launch('acp');
      child.stderr.resume();
      client = createOpenCodeAcpClient(child, { cwd: '/workspace', mcpServers: [] });
      await client.initialize();
      await client.createSession();
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), 45000);
      const result = await client.prompt('/usage', { signal: controller.signal });
      if (/authentication required|not signed in|please log in|login required|unauthorized/i.test(result.text || ''))
        throw new Error('Copilot login is no longer valid. Sign in again.');
      this.settle({
        state: 'ready', auth: 'signed_in', version: this.cap.version,
        models: this.cap.models, usage: [], usageAvailable: false,
        transport: 'app-linux', resume: true, streaming: true,
        reason: 'Copilot ACP session health check passed. Usage details are not available yet.',
      });
    } catch (error) {
      const message = String(error?.message || error);
      const authFailure = /authentication|unauthorized|not signed in|login required|please log in|token expired/i.test(message);
      this.settle({
        state: authFailure ? 'login_required' : 'unverified',
        auth: authFailure ? 'signed_out' : 'unknown',
        version: this.cap.version,
        models: this.cap.models,
        reason: authFailure ? 'GitHub Copilot login has expired. Sign in again.' : 'Copilot ACP health check failed: ' + message.slice(0, 240),
      });
    } finally {
      clearTimeout(timer);
      try { await client?.dispose(); } catch {}
      await terminate(child);
    }
    this.emit('agents.providers', { providers: [this.cap] });
    return this.cap;
  }
}

module.exports = { CopilotProvider };
