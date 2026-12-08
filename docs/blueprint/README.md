# Mobile Codex Custom — Project Constitution
Version 1.0.0 | Accepted baseline: 2026-12-08 | Status: Approved product direction; implementation not certified.

This directory is the normative product and engineering specification. If implementation conflicts with these documents, stop and reconcile before coding. A provider listed as a target is not thereby implemented, free, or Android-compatible.

## Mission
Build a unified Android coding workspace hosting multiple independently authenticated coding agents and model backends, with consistent chat, workspace, terminal, MCP, permission, diagnostics, and update experiences. Optimize for Android ARM64 and validate on Samsung Galaxy A71.

## Locked baseline
- Primary agents: OpenAI Codex, Google Antigravity, GitHub Copilot CLI, OpenCode via ACP.
- Claude Code remains optional legacy compatibility; multi-account Claude is not in the primary roadmap.
- Model backends: Gemini API, Groq, OpenRouter, OpenCode Zen where available, Ollama local/remote, and generic OpenAI-compatible endpoints.
- Account management is centralized, but authentication and multi-profile behavior remain provider-specific and must follow official mechanisms.
- Codex profile ceiling in this fork: target 100, subject to storage, performance, and compatibility tests.
- No automatic account rotation, quota pooling, credential extraction, OAuth interception, or bypass of provider limits.
- No paid fallback, auto-recharge, or billable model use without explicit user approval.
- Android app must be usable without a laptop. Ollama running directly on A71 is not required; remote/local-network Ollama is in scope.
- Preserve in-app custom release updater with signature, checksum, compatibility, and recovery checks.

## Product principles
1. Agent and model provider are separate concepts.
2. Use official documented CLI, ACP, OAuth, API-key, and endpoint mechanisms only.
3. Advertise only verified capabilities; chat-only models are not full coding agents.
4. A provider failure must not crash the app or corrupt another provider.
5. Secrets stay in app-private storage and must never enter logs.
6. Free status and quotas are dynamic metadata, not permanent promises.
7. Desktop success is insufficient; validate real ARM64 Android execution.
8. Each phase has acceptance tests; a registry entry or UI button is not completion.

## Normative documents
- [01 Product scope](01-product-scope.md)
- [02 Provider matrix](02-provider-matrix.md)
- [03 System architecture](03-system-architecture.md)
- [04 Accounts and security](04-accounts-security.md)
- [05 UI and UX](05-ui-ux.md)
- [06 Agentic workflows](06-agentic-workflows.md)
- [07 Android compatibility](07-android-compatibility.md)
- [08 Testing and release](08-testing-release.md)
- [09 Roadmap and gates](09-roadmap.md)

## Status vocabulary
Target = approved scope, not implemented. Planned = no complete adapter. Experimental = code exists but full tests/device verification incomplete. Verified = applicable tests pass on supported Android and official path is confirmed. Unavailable/disabled = must not be offered as usable.

## Change control
Changes to primary agents, model scope, account policy, security guarantees, Android minimums, or updater behavior require explicit product-owner approval. Record deviations and rationale in pull requests.

## Non-goals
No limit circumvention, entitlement sharing, credential extraction, guaranteed permanent free access, mandatory large local models on A71, or provider additions solely to inflate provider count.
