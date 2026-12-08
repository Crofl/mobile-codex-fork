# 03 Adapter contract (Phase 3)

Every provider runs through the same eight methods, checked by `provider-router.cjs` when the router is created:

| Method | Purpose |
|---|---|
| `check()` | Probe install, login, and model state. Returns the capability record. |
| `validate(member)` | Reject an invalid participant setting before a turn starts. |
| `run({room, member, prompt, images, signal, approve, event})` | Run one turn. Resolves `{text, sessionId}`. Permission requests go through `approve`. |
| `end(session)` | Stop a running turn and confirm termination. |
| `setupStart('install'\|'login')` | Start an installer or login. |
| `setupInput(text)` | Answer an interactive prompt. |
| `setupStop()` | Stop an installer or login. |
| `dispose()` | Release everything at shutdown. |

Registry rules (`provider-registry.cjs`):
- Only `verified-free` (with `verifiedFreeOn` and `docs`) or legacy `experimental` providers may be enabled by default.
- `planned`, `unavailable`, and `disabled` providers never run, even with a feature flag.
- Feature flags are per-provider booleans passed to the router. They can turn a non-legacy experimental provider on for testing without changing the default.
- Credential-like fields (token, secret, password, api key, credential, cookie) are rejected in the registry.

Proof: `tests/provider-router.test.cjs` runs a test-only dummy provider through `resolve → validate → run → dispose`, and shows that a broken adapter or a broken sibling provider does not affect the others.
