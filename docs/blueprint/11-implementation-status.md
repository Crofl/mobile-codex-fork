# Implementation Status — 2026-12-09

This is a living implementation ledger. The blueprint remains normative; this file records source progress and does not waive any phase acceptance gate.

## Current branch
- Repository: `Crofl/mobile-codex-fork`
- Branch: `feature/acp-client-v2`
- Pull request: #1 (draft)
- Device target: Samsung Galaxy A71, ARM64, Android 10+
- Policy: finish the planned source implementation and automated verification before the next device-install round. Device acceptance remains mandatory before release.

## Implemented in source

| Area | Current state | Evidence / limitation |
|---|---|---|
| OpenCode ACP | Experimental integration wired into Android host, provider router, session lifecycle, streaming, cancellation and mobile MCP bridge | Still needs real PRoot/ARM64 and A71 acceptance |
| English locale for OpenCode and Copilot account controls | Remaining account setup, experimental-state and model-backend labels translated in both packaged catalogs | Added catalog-parity and account-control translation regression tests; device language switching still needs final acceptance |
| Copilot CLI ACP | Experimental provider adapter, official npm package installation, official OAuth device-code login, isolated `COPILOT_HOME`, ACP launch, non-inference `/usage` health probe and mobile MCP permission bridge | ACP is public preview; CLI/runtime compatibility and OAuth storage behavior not device-verified |
| Copilot tool boundary | Official ACP `--available-tools` allowlist restricted to Android-hosted MCP tool names; native Copilot tools are excluded; requests without an explicit allow option are rejected before an Android approval prompt | Must validate exact runtime flag semantics and ACP tool behavior against a pinned CLI version/device acceptance |
| Shared foundations | Versioned agent/model contracts, adapter lifecycle validation, Android Keystore AES-GCM credential vault, secret-reference profile metadata and explicit approval-decision validation | Full contract migration across legacy agents and end-to-end secret-redaction regression still pending |
| Agentic task recovery | Persistent state transitions, approval/session/tool event metadata, crash recovery classification, task history UI, no automatic replay or prompt/delta persistence; agent file-write before-images are linked to task IDs and task history now previews and safely restores eligible snapshots after explicit confirmation | Remote-session resume action, whole-workspace shell-command snapshots and end-to-end device acceptance remain incomplete |
| Model backends | Gemini, Groq, OpenRouter, Ollama and generic OpenAI-compatible model catalog/chat adapters; Models settings UI; chat-only Model API agent with per-turn approval; up to 100 encrypted-key profiles can now be enabled/disabled without deleting credentials | OpenCode Zen remains managed by official OpenCode auth; usage/free-tier status is not inferred; API model capability metadata remains unknown unless supplied by the provider |
| Provider registry/UI | Copilot moved from an incorrect `verified-free` descriptor to opt-in `experimental`; Model API agent is enabled only after a backend profile is added; account and invite UI surfaces added | No Copilot multi-profile support claimed |
| Codex profiles | Up to 100 profiles; saved OAuth snapshots and switch-recovery backups now use Android Keystore AES-GCM; only the active runtime `auth.json` remains plaintext in app-private storage for the official CLI | Robolectric regression and real Android Keystore acceptance still required |

## Not yet implemented or not yet verified

- Formal capability negotiation and schema migration across every legacy agent/provider.
- OpenCode Zen model catalog through official agent runtime; API model usage/pricing metadata and quota reporting.
- Unified provider-specific account profile manager beyond existing Codex profile support; Model API profiles are managed separately but CLI multi-profile isolation is not implemented.
- Copilot multi-profile separation; the current integration deliberately exposes one isolated CLI home.
- Workspace/editor/Git/terminal feature parity audit and remaining UX work.
- Whole-workspace snapshots for shell-command side effects, remote-session resume UI and end-to-end interrupted-task recovery acceptance.
- Custom updater end-to-end signature, checksum, compatibility and rollback acceptance.
- Release signing key and signed production APK.
- Galaxy A71 acceptance for OpenCode, Copilot, existing Codex and Antigravity regression.

## Security and billing notes

- No quota rotation, token scraping, credential copying, automatic account switching, hidden paid fallback, or auto-recharge.
- Copilot Free/paid access and AI-credit limits are account- and time-dependent. The app does not infer free access from CLI installation and does not currently query Copilot usage; usage must be shown as unavailable until a supported, non-billable source exists.
- Copilot CLI may use an OS keychain or a plaintext config fallback on Linux. The isolated home is app-private, but Android Keystore-backed encryption has not been proven for this CLI credential store. Keep the provider experimental and do not describe the CLI token as Keystore-encrypted.
- ACP Copilot support is documented as public preview and may change.

## Next implementation sequence

1. Close shared contracts and security foundations.
2. Complete the model-backend adapters and catalog/capability metadata.
3. Complete provider-specific account management and profile isolation.
4. Continue workspace, terminal, session and agentic workflow integration.
5. Complete updater and release engineering.
6. Run full automated regression and security review.
7. Only then perform the consolidated Galaxy A71 install/acceptance round and fix all device findings before release.

A provider remains `experimental` until its full applicable acceptance gate passes.