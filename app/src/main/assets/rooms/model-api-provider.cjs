'use strict';
const { normalizeAgentCapabilities } = require('./contracts.cjs');

/**
 * A text-only, chat-mode adapter for API model backends.
 * It never receives workspace tools; every paid-capable turn requires Android approval.
 */
class ModelApiProvider {
  constructor({ manager, emit = () => {} } = {}) {
    if (!manager || typeof manager.listProfiles !== 'function' || typeof manager.listModels !== 'function' || typeof manager.chat !== 'function')
      throw new TypeError('ModelBackendManager is required');
    this.id = 'model-api';
    this.manager = manager;
    this.emit = emit;
    this.history = new Map();
    this.cap = normalizeAgentCapabilities({
      id: 'model-api', name: 'Model API', state: 'unchecked', auth: 'unknown',
      models: [], modes: ['chat'], resume: false, streaming: true,
      usage: [], usageAvailable: false, approval: 'android-approval',
      approvalModes: ['ask'], nativeApproval: true,
      status: 'experimental',
      reason: 'Add a model backend profile in Settings → Models.',
    });
  }

  async check({ force = false } = {}) {
    try {
      const configuredProfiles = await this.manager.listProfiles();
      const profiles = configuredProfiles.filter(profile => profile.enabled !== false);
      if (!profiles.length) {
        const allDisabled = configuredProfiles.length > 0;
        this.cap = normalizeAgentCapabilities({ ...this.cap, state: allDisabled ? 'unverified' : 'login_required',
          auth: allDisabled ? 'signed_in' : 'signed_out', models: [],
          reason: allDisabled ? 'All model backend profiles are disabled. Enable one in Settings → Models.'
            : 'Add a model backend profile in Settings → Models.' });
        return this.cap;
      }
      const models = [];
      const failures = [];
      for (const profile of profiles) {
        try {
          const catalog = await this.manager.listModels(profile.id, { force });
          for (const model of catalog) {
            models.push({
              ...model,
              id: profile.id + '::' + model.id,
              label: profile.label + ' · ' + (model.name || model.id),
              profileId: profile.id,
              backendId: profile.backendId,
              nativeModelId: model.id,
            });
          }
        } catch (error) {
          failures.push(profile.label + ': ' + String(error?.message || error).slice(0, 160));
        }
      }
      this.cap = normalizeAgentCapabilities({
        ...this.cap,
        state: models.length ? 'ready' : 'unverified',
        auth: 'signed_in',
        models: models.slice(0, 1000),
        reason: models.length ? (failures.length ? 'Some profiles could not be refreshed: ' + failures.join('; ') : '')
          : failures.join('; ') || 'No models are available in the configured profiles.',
        checkedAt: Date.now(),
      });
    } catch (error) {
      this.cap = normalizeAgentCapabilities({ ...this.cap, state: 'unverified', auth: 'unknown', models: [],
        reason: String(error?.message || error).slice(0, 300) });
    }
    return this.cap;
  }

  async validate(member) {
    if (this.cap.state !== 'ready') throw new Error(this.cap.reason || 'Configure a model backend first.');
    if (!member || typeof member.model !== 'string' || !this.cap.models.some(model => model.id === member.model))
      throw new Error('Select an available model from Settings → Models.');
    return true;
  }

  async run(input) {
    if (input.room?.mode !== 'chat') throw new Error('Model API agents support chat mode only; they cannot read or modify project files.');
    if (input.signal?.aborted) throw new Error('The model request was cancelled.');
    const selected = this.cap.models.find(model => model.id === input.member?.model);
    if (!selected) throw new Error('The selected model profile is no longer available. Refresh the model list.');
    const prompt = String(input.prompt || '');
    if (!prompt.trim()) throw new Error('The model prompt is empty.');
    if (prompt.length > 200000) throw new Error('The model prompt exceeds the 200,000-character limit.');
    if (typeof input.approve !== 'function' || !await input.approve(
      'Send prompt to ' + selected.label,
      'This prompt and conversation context will be sent to ' + selected.backendId +
        '. The provider may charge for usage. Cost and remaining credits are not verified by Mobile Codex.\n\n' +
        prompt.slice(0, 1200)
    )) throw new Error('The model request was not approved.');

    const key = input.room.id + '-' + input.member.id;
    const history = this.history.get(key) || [];
    const messages = [...history, { role: 'user', content: prompt }];
    const budget = 300000;
    while (messages.length > 2 && messages.reduce((total, message) => total + message.content.length, 0) > budget) messages.splice(0, 2);
    const result = await this.manager.chat(selected.profileId, selected.nativeModelId, messages, {
      signal: input.signal,
      onDelta: text => {
        if (!input.signal?.aborted) input.event({ kind: 'delta', text });
      },
    });
    if (input.signal?.aborted) throw new Error('The model request was cancelled.');
    const answer = String(result.text || '');
    if (!answer) throw new Error('The model returned an empty response.');
    const next = [...messages, { role: 'assistant', content: answer.slice(-200000) }];
    this.history.set(key, next.slice(-24));
    const sessionId = 'api-' + String(input.room.id).slice(0, 35) + '-' + String(input.member.id).slice(0, 35);
    input.event({ kind: 'session', id: sessionId });
    return { text: answer, sessionId };
  }

  async end() { return true; }
  async setupStart() { return { state: 'managed-in-model-settings' }; }
  async setupInput() { throw new Error('Model API profiles are managed in Settings → Models.'); }
  async setupStop() { return { ok: true }; }
  async dispose() { this.history.clear(); }
}

module.exports = { ModelApiProvider };
