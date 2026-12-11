# Implementation Status — 2026-12-11

This is a living implementation ledger. The blueprint remains normative; this file records source progress and does not waive any phase acceptance gate.

## Current branch
- Repository: `Crofl/mobile-codex-fork`
- Branch: `feature/agentic-acp-integration`
- Pull request: #3 (draft; current head `8853fb3` is being checked by Actions run #381 after PR #20 merged; device acceptance pending)
- Device target: Samsung Galaxy A71, ARM64, Android 10+
- Policy: finish the planned source implementation and automated verification before the next device-install round. Device acceptance remains mandatory before release.

## Implemented in source

| Area | Current state | Evidence / limitation |
|---|---|---|
| OpenCode ACP | Experimental integration wired into Android host, provider router, session lifecycle, streaming, cancellation and mobile MCP bridge | Still needs real PRoot/ARM64 and A71 acceptance |
| English locale for OpenCode and Model API controls | Remaining account setup, experimental-state and model-backend labels translated in both packaged catalogs | Added catalog-parity and account-control translation regression tests; device language switching still needs final acceptance |
| Copilot CLI ACP | Source adapter implemented but provider registration remains unavailable, official npm package installation, official OAuth device-code login, isolated `COPILOT_HOME`, ACP launch, documented `/usage` session-metrics probe and mobile MCP permission bridge | ACP is public preview; adapter source remains unavailable until Free-only entitlement and hard no-overage controls are enforceable. GitHub documents `/usage` as displaying session metrics but does not explicitly guarantee that it is model-free; the source comment no longer makes that claim. CLI/runtime compatibility and OAuth storage behavior are not device-verified |
| Copilot tool boundary | Official ACP `--available-tools` allowlist restricted to Android-hosted MCP tool names; native Copilot tools are excluded; requests without an explicit allow option are rejected before an Android approval prompt | Must validate exact runtime flag semantics and ACP tool behavior against a pinned CLI version/device acceptance |
| Shared foundations | Versioned agent/model contracts, adapter lifecycle validation, Android Keystore AES-GCM credential vault, secret-reference profile metadata and explicit approval-decision validation; provider capability/model descriptors now pass through recursive credential-field filtering, free-text token redaction and bounded plain-data serialization (PR #20; CI passed and merged) | Full migration across remaining legacy agent/provider payloads and assurance against unknown future secret formats remain review items |
| Agentic task recovery | Persistent state transitions, approval/session/tool event metadata, crash recovery classification, task history UI, no automatic replay or prompt/delta persistence; agent file-write before-images are linked to task IDs and task history now previews and safely restores eligible snapshots after explicit confirmation | Remote-session resume action, whole-workspace shell-command snapshots and end-to-end device acceptance remain incomplete |
| Model backends | Gemini, Groq, OpenRouter, Ollama and generic OpenAI-compatible model catalog/chat adapters; Models settings UI; chat-only Model API agent with per-turn approval; encrypted-key profiles can be enabled/disabled without deleting credentials; no application-defined profile-count cap | OpenCode Zen remains managed by official OpenCode auth; usage/free-tier status is not inferred; API model capability metadata remains unknown unless supplied by the provider |
| Provider registry/UI | Copilot is `unavailable` and cannot be enabled until a hard no-overage control is enforceable; Model API agent is enabled only after an explicitly configured backend profile is added; account and invite UI surfaces added | No Copilot multi-profile support claimed |
| Codex profiles | No application-defined maximum; saved OAuth snapshots and switch-recovery backups use Android Keystore AES-GCM; only the active runtime `auth.json` remains plaintext in app-private storage for the official CLI | PR #16 Android unit/SecretVault CI passed; real Android Keystore/Galaxy A71 acceptance remains required |

## Not yet implemented or not yet verified

- Formal ACP capability negotiation and schema migration beyond the current shared adapter capability normalization.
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
- Copilot Free/paid access and AI-credit limits are account- and time-dependent. The CLI session credit cap is a soft limit, not a hard billing stop. The app cannot verify the account's Free-only entitlement or account-level $0 overage hard stop, so the provider remains unavailable. The app does not infer free access from CLI installation or usage.
- Copilot CLI may use an OS keychain or a plaintext config fallback on Linux. The isolated home is app-private, but Android Keystore-backed encryption has not been proven for this CLI credential store. Keep the provider unavailable and do not describe the CLI token as Keystore-encrypted.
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

## CI checkout correction — 2026-12-11

- PR #7 merged the pull-request checkout validation fix. The Android workflow now fetches the live target branch ref and verifies both parents of GitHub's synthetic merge commit against the current base SHA and exact PR head SHA.
- The correction passed the full PR #7 workflow: responsive browser layouts, UI/source checks, Python packaging/release tests, Android build/checks and Android–desktop project-transfer interoperability.
- PR #3 was revalidated on a fresh pull-request workflow run after the checkout correction; the previous failed run predates that correction and is not evidence of an application-test failure.
- Device acceptance on the Galaxy A71 remains outstanding; OpenCode stays experimental/disabled and Copilot stays unavailable until its documented billing and entitlement gates can be enforced.

## Previous full automated verification — 2026-12-11

- PR #3 head `59b093b4080e1a05b4175555ab9611ee9413625707b71f89976068ceec72250c` passed both required checks: `Fast UI and source checks` and `Build verified APK once`. This is historical evidence for that earlier head; the current PR #3 head `ecd874c` is being validated by run #371.
- The passing fast job included UI logic, packaging/release tests and responsive browser layout checks. The passing Android job included the Android build/check workflow and Android–desktop project-transfer interoperability.
- The Android workflow's release-signing and publishing steps were skipped as intended: no production signing key is configured and this pull request is not a release.
- Added a 1 MiB maximum secret-value size and a pre-allocation ciphertext file-size guard in `SecretVault.get`, with a regression test proving the guard precedes `readAllBytes`.
- The CI pass establishes automated build/test status only. It does not replace on-device validation, provider acceptance, full security review, updater signature/rollback acceptance or release signing.


## Credential redaction expansion — PR #9 — 2026-12-11

- Extended pattern-based output redaction to GitHub personal/OAuth/user-to-server/server-to-server/refresh/fine-grained token prefixes (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`) and Groq API keys (`gsk_`).
- Added explicit coverage for `Authorization: token <GitHub token>` and HTTPS GitHub remote user-info credentials such as `https://user:password@github.com`. Ordinary GitHub URLs and credentials on non-GitHub hosts are left unchanged by the URL rule.
- Regression tests include short ordinary prefix-like text to guard against false positives. Redaction remains format-pattern-based; it cannot prove that every possible future credential format is covered.
- GitHub Actions run #326 for PR #9 passed both jobs: `Fast UI and source checks` (npm UI/source tests, Python packaging/release tests and responsive browser layout checks) and `Build verified APK once` (Android debug/release assembly, Android unit tests, lint, Android-test assembly and project-transfer interoperability).
- Signing, publication, and private test-release steps were skipped because this is not a trusted release workflow and no production signing key is configured.
- Galaxy A71 / ARM64 PRoot provider acceptance was not run. It remains an outstanding release gate.


## Secret vault and Engine diagnostic boundary — verification audit — 2026-12-11

- Confirmed `SecretVault.get` checks `Files.size(source.toPath())` against the 1 MiB plaintext-derived encoded limit before `Files.readAllBytes`, then validates the allocated byte-array length again.
- The repository contains `tests/secret-vault.test.cjs`, which statically asserts that the pre-allocation guard precedes `readAllBytes`, and `app/src/test/java/dev/mobilecodex/app/SecretVaultTest.java`, a JUnit test that creates an oversized ciphertext and asserts the exact pre-read size-guard error (so it fails if the code reaches the later format/Keystore path).
- Reviewed the `Engine.java` `host.secret` RPC path: secret values are returned only through the internal RPC response to the agent service; that branch contains no logging or diagnostic-report call. `DiagnosticFailure.snapshot` emits fixed classifications rather than exception messages, and `DiagnosticFailureTest` checks that secret-like error messages are not serialized.
- Added a regression assertion for this Engine/diagnostic boundary in `tests/secret-vault.test.cjs`.
- GitHub Actions run #372 successfully executed and passed the JUnit SecretVault test as part of the Android unit-test job; no local Android Gradle execution is claimed.
- Local Android SDK / Gradle execution was not performed in this audit. The JUnit test and CI Android build/check are verified on run #372; Galaxy A71 device behavior remains **not verified**.

## Follow-up verification and hardening — PRs #11–#20 — 2026-12-11

- **PR #11 — process termination test helper:** Linux `alive(pid)` reads `/proc/<pid>/stat` and treats state `Z` as not alive; platforms without `/proc` retain `process.kill(pid, 0)`. Live-child control and original grandchild process-group assertions remain intact. GitHub Actions run #330 passed Node/UI (481/481), responsive browser checks, Python packaging/release tests, Android debug/release builds, unit tests, lint, Android-test assembly and project-transfer interoperability. **Merged.**
- **PR #12 — shared adapter capabilities:** CLI capabilities are normalized on construction and after probe results; `approvalModes` comes from the provider registry, preserving Claude `auto-review`. Runtime `missing` maps to `install_required`; `unavailable` and `unsupported` remain distinct. Final run #349 passed Node/UI (483/483) and Android checks. **Merged.**
- **PR #13 — Robolectric:** stable downgrade to `4.14.1` produced 59 failures among 471 Android unit tests, primarily AndroidKeyStore and Robolectric Environment failures. Compatible `4.19-beta-1` is retained with an explanatory build comment. Final run #370 passed both required jobs. **Merged.**
- **PR #14 — ACP permission choices:** tests assert only `allow_once` can be returned; persistent allow and all reject options are never returned as grants. Copilot `/usage` comment no longer claims the command is model-free because official docs do not guarantee that. Final run #365 passed both jobs. **Merged.**
- **PR #15 — task recovery:** raw `tasks.json` assertions prove prompt/delta sentinels are not persisted; restart coverage verifies `autoReplay: false` and the no-replay message. The no-`provider.run()` assertion is a source-level guard, not runtime provider-spy proof. Final run #368 passed 486/486 Node/UI tests and both CI jobs. **Merged.**
- **PR #16 — SecretVault / Engine:** adds `SecretVaultTest.oversizedCiphertextIsRejectedByFileSizeGuardBeforeRead` and a source guard for the Engine `host.secret` diagnostic boundary. Previous run #359 failed before tests because Maven Central returned HTTP 429 during dependency resolution. Rebased run #372 passed 486/486 Node/UI tests and Android build/check, including `testDebugUnitTest`, `testReleaseUnitTest`, lint and Android-test assembly. **Merged.** No local Android SDK run is claimed.
- **PR #19 — normalized provider-state UI regression:** test-first JSDOM coverage recorded the pre-fix label mismatch (`확인 전` instead of `CLI 설치 필요`) in run #361. The fix maps `install_required` to the existing translation, disables Login for both `missing` and `install_required`, keeps Install enabled, and preserves `unavailable` / `unsupported` labels. Final run #363 passed 484/484 Node/UI tests and both CI jobs. **Merged.**
- **PR #17 — provider phase and implementation documentation:** the previous head `197e488` is being rebased from base `cca3e9e` onto current feature head `8853fb3` after PR #20 merged. Run #380 passed UI logic, Python packaging/release and responsive browser layouts on the old base; its Android job is not accepted as final evidence for the new base. Fresh CI is required after this rebase.
- **PR #20 — provider capability metadata security boundary:** recursive capability/model-descriptor sanitization removes credential-shaped fields, redacts free-text token patterns, bounds depth/size and avoids invoking getters or copying prototype-bearing values. Rebased run #378 passed both required CI jobs, including UI/source, packaging/release, responsive browser and Android build/check. **Merged into `feature/agentic-acp-integration` at `8853fb3`.** No local Android SDK or physical-device test is claimed.
- PR #10 was closed as a stale duplicate after the equivalent zombie-aware process-helper fix merged through PR #11. PRs #11–#16, #19 and #20 are merged. PRs #17 and #3 remain Draft; PR #3 is not merged into `main`. No billing policy, OpenCode opt-in default or production-signing policy was relaxed.

## Current validation snapshot — 2026-12-11

- PR #3 head `8853fb3`: Actions run #381 is validating the feature branch after PR #20 merged; earlier head `cca3e9e` passed both required jobs in run #376.
- PR #20 merged at `8853fb3`: Actions run #378 passed Fast UI/source/browser and Android build/check.
- PR #17 documentation branch is being rebased onto `8853fb3`; its prior run #380 passed fast UI/source/browser checks on the old base, but its Android job must be revalidated on the rebased head.
- Galaxy A71 / ARM64 PRoot acceptance, final provider acceptance, updater signature/rollback acceptance and production release signing remain unverified.
