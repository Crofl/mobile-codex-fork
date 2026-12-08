# Phase 0 — Repository Audit (2026-12-08)

## Scope and method
Read-only inspection of branch `feature/acp-client-v2` at blueprint commit `6e87209012c1a1347f559f02cfc401ce66fcd7b5814ff88f0cd32f301047d7e8`. Inspected Android Gradle configuration and workflow, provider registry/router/service, CLI provider/runtime, ACP modules/tests, Android host bridge, account profile storage, and UI provider surfaces.

This is a source audit, not a claim of a successful Android device build or A71 end-to-end test.

## Repository baseline
- Android application module: `:app`; AGP 8.9.2; Gradle wrapper 8.13; Java 17; compile/target SDK 35; min SDK 29; ARM64-only native ABI.
- Application ID: `dev.mobilecodex.fork`; source namespace remains `dev.mobilecodex.app`.
- Build has a mandatory `verifyRuntime` pre-build task. A valid build needs prepared devtools assets, ARM64 native tools, and bundled runtime libraries; this cannot be replaced by a simple Gradle compile.
- Android workflow runs UI/source checks, Node tests, Python packaging tests, responsive browser tests, then Android debug/release builds, unit tests, lint, and Android-test APK assembly.
- On commit `6e87209`, the latest PR workflow run was still in progress at audit time. UI logic and Python packaging/release tests had passed; browser layout checks were still running. No Android build conclusion was available yet.
- The preceding commit `a9d35f5` had a successful Android workflow run. That result does not certify the newer blueprint commit.

## Current provider architecture
- `provider-registry.cjs` is the descriptor source of truth; `provider-router.cjs` enforces an adapter contract: check, run, validate, end, setupStart, setupInput, setupStop, dispose.
- `service.cjs` currently creates only `CliProvider` instances and rejects descriptors whose adapter is not `cli`. It does not import or instantiate an ACP adapter.
- `providers.cjs` implements the shared Claude/Antigravity CLI lifecycle, local MCP relay, approval gate, streaming, cancellation, and bounded process cleanup.
- `provider-runtime.py` accepts only `claude` and `agy`; its command parser and runtime branches do not include OpenCode or Copilot.
- `AgentBridge.java` copies the room service and Python runtime scripts into app-private storage and launches the Node service.
- `Engine.java` allowlists only `claude` and `agy` for `host.launch`, with actions probe/install/login/run. The host also owns room leases, tool authorization, approvals, and workspace access. Any new provider must reuse these controls rather than introducing a second tool path.
- The web agent UI currently exposes Claude and Antigravity only. Registry entries alone do not make a provider visible or runnable.

## ACP/OpenCode status
- ACP transport, client, OpenCode launch helpers, and protocol tests exist.
- Existing tests cover NDJSON/JSON-RPC mechanics, ACP initialization/session creation, permission request routing at client level, cancellation/streaming primitives, and OpenCode launch argument validation.
- Missing integration: no ACP provider adapter in `providers.cjs` or equivalent; no service/router registration; no OpenCode install/auth/probe host action; no Android launch allowlist; no ACP process lifecycle connected to the room lease and mobile MCP permission bridge.
- The protocol tests use in-memory child-process streams. They do not prove the OpenCode ARM64 binary works under the app's PRoot Linux runtime on Android.

## Registry accuracy and product UI
- Claude and Antigravity are legacy CLI adapters; both are configured as single-profile.
- Copilot is listed as `verified-free` but has `adapter: null`, is opt-in, and has no UI/runtime integration. The descriptor note itself says the app adapter and mobile MCP bridge are not implemented. Treat this as entitlement research only, not a usable provider.
- Mistral and Groq are planned; Qwen is unavailable. An API free tier must not be presented as a ready-to-run agent.
- Account profile support with a 100-profile ceiling belongs to the Codex `AccountProfiles` implementation. It is not a universal multi-account system for Claude, Antigravity, Copilot, or OpenCode.
- The current UI dynamically displays Codex profile count, but provider-specific account cards are still limited to Claude/Antigravity and do not implement multi-profile management.

## Security and integration invariants to preserve
1. Keep agent runtimes and model backends as separate registries/contracts.
2. Never expose credentials to WebView/UI or store secrets in provider descriptors, logs, or test snapshots.
3. Route all project/phone operations through the existing Android room lease, mode checks, permission gate, approval flow, and MCP relay.
4. Validate executable paths, working directories, process termination, stdout/stderr separation, timeouts, and cleanup.
5. Do not implement automatic quota rotation, account pooling, OAuth token extraction, or paid-fallback behavior.
6. Keep unsupported providers disabled and label status according to implemented, tested capability—not marketing/free-tier availability.

## Phase 0 gaps and exit gate
- [x] Repository and source architecture inspected.
- [x] Provider inventory and adapter gaps documented.
- [x] Existing ACP test scope and limitation documented.
- [ ] Latest branch CI completes successfully, including Android build/unit/lint/release tasks.
- [ ] Reproducible debug APK artifact is produced from the audited commit.
- [ ] A71 baseline startup, login, agent chat, stop/cancel, and workspace-permission smoke test is recorded.

**Gate decision:** source audit is complete, but Phase 0 is not closed. Do not enable OpenCode/Copilot in the UI or describe either as working until the Android host integration and device acceptance gates pass. Phase 1/2 implementation should begin after the current build baseline is confirmed, or explicitly proceed as a gated implementation branch with CI/device validation still outstanding.
