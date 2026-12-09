'use strict';

const { OpenCodeProvider } = require('./opencode-provider.cjs');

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
        const detail = JSON.stringify({
          toolCall: request?.toolCall || null,
          options: (request?.options || []).map(option => ({ name: option.name, kind: option.kind })),
        }).slice(0, 6000);
        const approved = await turn.approve('GitHub Copilot requests tool permission', detail);
        if (!approved) return null;
        const allowed = (request?.options || []).find(option =>
          ['allow_once', 'allow_session', 'allow_always'].includes(option.kind));
        return allowed?.optionId || null;
      },
    }, 'copilot');
    this.cap.name = 'GitHub Copilot';
    this.cap.models = [{ id: 'account-default', label: 'Copilot account default', efforts: [] }];
    this.cap.nativeApproval = true;
    this.cap.approval = 'android-approval';
  }
}

module.exports = { CopilotProvider };
