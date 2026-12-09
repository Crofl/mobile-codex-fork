'use strict';
// Connects the registry to adapters. One provider failing never affects another:
// each adapter is created separately, and only enabled providers are ever created.
const registry = require('./provider-registry.cjs');

/**
 * Methods every adapter must provide. The CLI adapter (CliProvider in providers.cjs) implements
 * these today; a new provider only needs to implement the same names to join the same flow.
 *   check()          probe install/login/model state and return the capability record
 *   run(input)      run one turn and resolve {text, sessionId}
 *   validate(member) reject an invalid participant setting before a turn starts
 *   end(session)    stop a running turn's process and confirm termination
 *   setupStart(action) install | login
 *   setupInput(text)   answer an interactive installer or login prompt
 *   setupStop()     stop an installer or login
 *   dispose()       release everything, used at shutdown
 */
const ADAPTER_CONTRACT = Object.freeze(['check', 'run', 'validate', 'end', 'setupStart', 'setupInput', 'setupStop', 'dispose']);

class ProviderError extends Error {
  constructor(code, message) { super(message); this.name = 'ProviderError'; this.code = code; }
}

function assertAdapter(adapter, id) {
  if (!adapter || typeof adapter !== 'object') throw new ProviderError('adapter-invalid', id + ': adapter is missing');
  const missing = ADAPTER_CONTRACT.filter(name => typeof adapter[name] !== 'function');
  if (missing.length) throw new ProviderError('adapter-invalid', id + ': adapter lacks ' + missing.join(', '));
  return adapter;
}

class ProviderRouter {
  /**
   * @param {object} options
   * @param {object[]} [options.registry] provider descriptors, defaults to the built-in registry
   * @param {object} [options.flags] per-provider overrides, e.g. {claude: true}
   * @param {(descriptor: object) => object} options.create builds an adapter for an enabled descriptor
   */
  constructor({ registry: list = registry.PROVIDERS, flags = {}, create }) {
    const problems = registry.validate(list);
    if (problems.length) throw new ProviderError('registry-invalid', problems.join('; '));
    if (typeof create !== 'function') throw new ProviderError('router-invalid', 'create must be a function');
    this.list = list;
    this.flags = { ...flags };
    this.create = create;
    this.adapters = new Map();
    for (const descriptor of registry.enabled(flags, list)) {
      if (!descriptor.adapter) continue; // enabled but without an adapter yet: nothing to run
      this.adapters.set(descriptor.id, assertAdapter(create(descriptor), descriptor.id));
    }
  }

  /** Public view of every registered provider, for the UI. */
  describe() { return this.list.map(descriptor => registry.publicView(descriptor, this.flags)); }

  /** Adapters that are enabled and running. */
  active() { return [...this.adapters.values()]; }

  /**
   * Explicitly enable or disable an experimental provider.
   * Only opt-in experimental adapters may be toggled at runtime.
   */
  async setEnabled(id, enabled) {
    if (typeof enabled !== 'boolean') throw new ProviderError('provider-flag-invalid', 'enabled must be a boolean');
    const descriptor = registry.find(id, this.list);
    if (!descriptor) throw new ProviderError('provider-unknown', '지원하지 않는 에이전트입니다.');
    if (descriptor.status !== 'experimental' || descriptor.enabledByDefault !== false || !descriptor.adapter)
      throw new ProviderError('provider-opt-in-not-allowed', '이 공급자는 실험적 선택 활성화를 지원하지 않습니다.');
    if (enabled) {
      if (!this.adapters.has(id)) this.adapters.set(id, assertAdapter(this.create(descriptor), id));
      this.flags[id] = true;
    } else {
      const adapter = this.adapters.get(id);
      if (adapter) {
        await adapter.dispose();
        this.adapters.delete(id);
      }
      this.flags[id] = false;
    }
    return registry.publicView(descriptor, this.flags);
  }

  /** Returns the adapter for an enabled provider, or throws a ProviderError with a stable code. */
  resolve(id) {
    const descriptor = registry.find(id, this.list);
    if (!descriptor) throw new ProviderError('provider-unknown', '지원하지 않는 에이전트입니다.');
    if (!registry.isEnabled(descriptor, this.flags)) throw new ProviderError('provider-disabled', '이 에이전트는 현재 사용할 수 없습니다.');
    const adapter = this.adapters.get(id);
    if (!adapter) throw new ProviderError('provider-not-implemented', '이 에이전트의 연결 방식은 아직 구현되지 않았습니다.');
    return adapter;
  }

  async disposeAll() {
    await Promise.allSettled([...this.adapters.values()].map(adapter => adapter.dispose()));
  }
}

module.exports = { ProviderRouter, ProviderError, ADAPTER_CONTRACT, assertAdapter };
