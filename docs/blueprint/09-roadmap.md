# 09 — Development Roadmap and Acceptance Gates

## Phase 0 — Audit and baseline
Deliver repository map, build baseline, provider inventory, A71 baseline, test gap list. Gate: reproducible debug build and documented existing tests.

## Phase 1 — Shared foundations
Versioned agent/model contracts, separate registries, account metadata, secure credential abstraction, permission and cost guard interfaces. Gate: contract tests and secret-redaction tests.

## Phase 2 — OpenCode ACP
ACP adapter, Android runtime strategy, official auth, sessions, streaming, cancellation, MCP, permission bridge. Gate: end-to-end coding task passes on A71.

## Phase 3 — GitHub Copilot CLI
Official install/runtime, login, agent mode, streaming, tool bridge, AI-credit disclosure. Gate: Free/paid behavior accurate, no hidden paid fallback, end-to-end task passes on A71.

## Phase 4 — Model backends
Gemini, Groq, OpenRouter, OpenCode Zen where available, generic OpenAI-compatible endpoint, Ollama remote. Gate: discovery, capabilities, auth, streaming, errors, pricing/free metadata and tool compatibility verified.

## Phase 5 — Account manager
Unified account UI, Codex profile scaling, API-key profiles, supported Antigravity/Copilot/OpenCode profile handling, logout/deletion. Gate: profile isolation and security tests; unsupported providers remain single-profile.

## Phase 6 — Workspace and UI
Redesigned navigation, chat, model selector, project explorer, editor, terminal, sessions, integrations. Gate: core workflows usable on A71 without UI deadlocks.

## Phase 7 — Agentic workflow
Plan/execute, tool timeline, approvals, snapshots, diff review, testing, recovery. Gate: acceptance scenario in 06 passes.

## Phase 8 — Updater and release engineering
Custom release channel, signed artifacts, checksum, compatibility checks, changelog, recovery. Gate: clean install and in-app update tested on A71.

## Phase 9 — Final stabilization
Full regression, performance profiling, security review, documentation, production APK. Gate: all release requirements in 08 pass.

## Priority
First prove OpenCode ACP because it expands access to multiple model backends. Then Copilot CLI. Build model adapters independently of agent UI. Keep Codex and Antigravity stable. Claude remains optional and receives regression fixes only unless scope is explicitly changed. Do not skip failed phase gates.

## Change requests
Removing a primary agent, adding entitlement-sensitive flows, changing security, Android support, or release integrity requires explicit product-owner approval.
