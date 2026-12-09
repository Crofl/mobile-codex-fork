# Mobile Codex fork: multi-provider development (from 0.4.8)

Basis: `mobile-codex-0.4.8.zip` (sha256 `adff9162c15c381d43d74c51867c2ef177e5604c795284cf803ec31df438b63a`) and
`Rancangan_Pengembangan_Mobile_Codex_Multi_Provider.docx` (sha256 `bd5d1943a6326894ce46e69b151f0dc3ca10a4d02cc8ac68404a4d40050e60ab`).
Commit `7f46530` is the unmodified 0.4.8 baseline; subsequent commits contain the fork implementation.

## Phase status

| Phase | Result | Notes |
|---|---|---|
| 0 Baseline | Done | Baseline tests: 382/384 pass. The 2 failures are SIGTERM/process-group tests that depend on the sandbox (see 01). |
| 1 Audit | Done (Node and affected Java) | See 01-baseline-and-audit.md. |
| 2 Provider matrix | Preliminary | Desk research only. Needs owner sign-off. See 02-provider-matrix.md. |
| 3 Provider contract and registry | Done in Node | Registry, router, and contract are in place. One dummy provider runs through the same flow in tests. Codex stays outside the registry because it is driven by the Java app-server. |
| 4 OpenAI/Codex multi-account | Partial | Existing isolated profile snapshots and atomic switching are preserved; the fork imposes no fixed profile-count cap. Full device validation remains pending. |
| 5 Google multi-account | Blocked | Not implemented. Google's terms for third-party tools calling `agy` must be verified first (see 04). |
| 6 New providers | Not started | No candidate has a verified free agent path. All are `planned` or `unavailable` in the registry. |
| 7 Provider UI | Partial | Local-model UI removed. Registry status is exposed as `agents.providers.registry`, but the UI does not yet render planned providers. |
| 8 Remove local models | Done | Node module, Java paths, UI, handlers, catalog strings and tests removed. Stale files are deleted on install. |
| 9 Tests and security | Partial | 30 new Node tests. Java `AgentGroupTest` runs 8/8 against a test-only `org.json` harness. Other Java tests and device tests were not run. |
| 10 Release and signing | Partial / gated | Fork applicationId and version identity are isolated; CI can build test APKs. Dedicated release signing and a public release remain blocked on owner-provisioned key material and device validation. |
| 11 Documentation | Done | This folder. |

## Node changes (verified: full suite run)

- `rooms/provider-registry.cjs`: the only list of providers. Validates status rules, rejects credential-like fields, and gives enabled-by-default only to verified-free or legacy providers.
- `rooms/provider-router.cjs`: creates adapters only for enabled providers. Rejects any adapter that lacks the contract methods. Failure in one provider does not affect another.
- `rooms/permission-gate.cjs`: the chat/read/write and auto-review rules, extracted from `providers.cjs` with identical order and messages.
- `rooms/redact.cjs`: removes tokens, keys, JWTs, OAuth `code=` and `state=` from setup output and diagnostics. The validated OAuth login URL is delivered only through the separate `loginLink` event.
- `rooms/service.cjs`: builds providers from the registry. Local-model actions removed. Error text is redacted.
- `rooms/providers.cjs`: uses the gate and redaction. Behavior otherwise unchanged.
- Removed: `rooms/local-models.cjs` and its test.

## Java and web changes (not compiled for Android)

- Removed `local` from `AgentGroup`, `ProviderSettings`, `Engine` (snapshot, `agents.local.models`, `settings.local.*`, local start branch), `AgentBridge`, and the web UI (`agents-ui.js`, `app.js`, `index.html`, `agents.css`, translation catalogs).
- `ProviderSettings` deletes leftover `local` defaults on startup.
- Stale installs: `AgentBridge` deletes `local-models.cjs` on startup, along with the other earlier stale files.
- Verification limits: `javac` syntax check passes for every changed Java file. `AgentGroupTest` runs 8/8. `ProviderSettingsTest` and `AgentEngineTest` were not run because they need Android classes. The Android build was not run.

## Open decisions for the owner

1. Approve the Phase 2 matrix (02). Until then, no provider beyond claude and agy may be enabled.
2. Codex account profiles have no application-defined count cap; the regression test creates 129 distinct profiles and verifies the 129th is saved.
3. Verify Google's terms for third-party tools that run `agy --print` (04). This decides whether Phase 5 can happen.
4. Choose the release identity. A fork signed with its own key cannot update the official app in place. Changing applicationId would install it alongside the original.
5. Choose whether the legacy experimental providers (claude, agy) stay enabled. Both shipped in 0.4.8 and are kept as-is.
