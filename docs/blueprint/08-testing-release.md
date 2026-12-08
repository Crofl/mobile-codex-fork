# 08 — Testing, Quality Gates, and Release

## Test pyramid
Unit tests for registry, adapters, profiles, permissions, cost guard. Integration tests for provider protocols, auth, ACP, MCP, terminal bridge and files. End-to-end coding tasks. Real-device lifecycle/performance/network tests. Security tests for secrets, traversal, authorization, untrusted project content and paid fallback.

## Provider acceptance
Official path/terms reviewed; ARM64 runtime works; auth works; health works; prompt/stream works; session behavior documented; tools pass permission router; workspace file operations work; cancellation works; rate-limit/error handling works; secrets redacted; automated and on-device tests pass.

## Core regressions
Codex profile boundary and existing behavior; registry invalid-state rejection; provider failure isolation; no stale max-7 label; agent/model distinction; chat-only model restriction; no paid fallback without confirmation; account logout/deletion; cancellation/recovery; workspace path isolation.

## Release channels
Keep upstream release and Mobile Codex Custom release repository distinct. No cross-channel overwrite without compatibility/migration rules.

## Release integrity
Signed APK, managed signing key, version metadata, release notes, SHA-256, artifact provenance, compatibility metadata, updater signature/checksum verification, recovery on update failure. No production-ready claim until signing, updater, and on-device upgrade tests pass.

## Release gate
All P0 tests pass; no known critical/high security issue; primary providers meet declared status; A71 acceptance passes; updater integrity passes; migration/rollback documented; release notes and limitations published.

## Provider status definitions
Planned: no complete adapter. Experimental: implemented but incomplete tests/device proof. Verified: applicable suite passes. Unavailable: unsupported currently. Disabled: intentionally not offered.
