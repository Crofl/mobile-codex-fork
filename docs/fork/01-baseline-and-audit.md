# 01 Baseline and audit (Phases 0–1)

## Baseline
- Commit `7f46530` (unmodified 0.4.8). Git was created in the workspace for tracking only.
- Node tests on baseline: 384 total, 382 pass. Failures are `stop kills a SIGTERM-ignoring leader…` and `a process that exits on its own still closes when a child keeps its stdout`. Both depend on process-group signals in this sandbox. They were failing before any change.
- Android toolchain: Java and Gradle exist, but the Android SDK, the Gradle distribution, and Maven/Google repositories are not reachable. Only npm and PyPI are allowed. An APK build therefore cannot be produced here.

## Findings (verified in code)
1. Providers were hard-coded in `service.cjs` (`claude`, `agy`, plus a `local` branch). Adding a provider meant editing several files. → Replaced by the registry and router.
2. The local-model path (`local-models.cjs`) was spread across Java, the WebView, and catalogs. It also allowed a loopback endpoint with an optional key. → Removed entirely (Phase 8).
3. `providers.cjs` `mcp()` held the mode and approval rules inline. They were correct but not testable. → Extracted to `permission-gate.cjs` with identical order.
4. The setup output (install/login) is forwarded to the UI, and stderr was forwarded without filtering. A token printed by a CLI could reach the UI. → Redaction added for tokens, keys, JWTs, OAuth `code` and `state`; the validated OAuth URL travels only in its separate structured `loginLink` event. OAuth `code=`/`state=` are kept because the login URL must work.
5. `AccountProfiles.java` already has the safety work: atomic writes, staged switches with recovery markers, identity matching to prevent duplicates, key validation against path traversal, and a public view with no tokens. It does **not** enforce a profile limit.
6. `AgentGroup` and `Engine` reject unknown agents. Old chats that reference `local` drop it automatically because `AgentGroup.agent()` returns null.
7. Codex is not in the registry. It is driven by the Java app-server, not the CLI path, so it is out of scope for the router.

## Not changed (by decision)
- Package identity, versionCode, and versionName.
- Updater behavior.
- Codex and the Java account flow.
