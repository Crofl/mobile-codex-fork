# 04 — Accounts, Authentication, and Security

## Account manager
Centralize connect/disconnect, profile naming, active selection, connection checks, auth-expiry status, provider setup guidance, safe deletion. Centralize UX, not provider entitlement rules.

## Profile policy
- Codex: no application-defined maximum; validate storage, performance, and auth behavior; manual selection only.
- Antigravity: multiple profiles only if official runtime documents a supported mechanism; otherwise one profile.
- Copilot: official GitHub auth; keep unavailable until Free-only access and hard no-overage behavior can be verified; multiple profiles only if supported and tested.
- OpenCode: isolate configuration only through supported CLI mechanisms; never copy undocumented token stores.
- Gemini, Groq, OpenRouter: multiple user-owned API-key profiles allowed under provider terms, without application-defined profile-count caps.
- Ollama: multiple endpoint profiles allowed; secure remote access required.
- Claude: multi-account excluded from this roadmap.

## Credential protection
Keep credentials app-private. Encrypt using Android Keystore-backed keys where feasible. Ordinary preferences/databases store references and metadata only. Never commit secrets or include them in assets, logs, analytics, backups, bug reports. Redact authorization headers, API keys, cookies, tokens, and secret-like values. Clear profile secrets on deletion according to provider logout semantics. Do not overclaim secure deletion.

## Authentication
Prefer provider-owned browser/device authorization or official CLI login. User-initiated and visible. No OAuth interception, credential scraping, or cross-provider token reuse.

## Independent permission gates
Account authorization, app/workspace permissions, tool permissions, and cost permissions are separate checks.

## Prohibited
Automatic rotation to evade limits; quota pooling; entitlement sharing; token scraping; plan-check bypass; hidden paid fallback; auto-recharge; credentials in project files/logs.

## Security tests
Secret leakage; profile isolation; logout/deletion; app restart/process death; path traversal; malicious tool arguments; approval bypass; untrusted project instructions; paid fallback prevention; bridge allowlist and filesystem boundaries.
