# Validation record — 8 December 2026

## Completed in this continuation
- Set the Android package ID to `dev.mobilecodex.fork`; retained Java namespace `dev.mobilecodex.app` to avoid a risky mass rename.
- Set app label to `Mobile Codex Fork`, initial version `0.1.0` / versionCode `1`.
- Removed the upstream app update repository as the default. The owner must set the fork's own `owner/repository` in Settings → Updates.
- Removed the upstream diagnostic relay backend/workflow and disabled the app reporting endpoint. A fork-owned relay must be built and audited before reports can be sent.
- Removed the fixed seven-profile cap; Codex profiles are limited only by practical device storage/runtime capacity.
- Added a first-release manifest bootstrap that only creates versionCode 0 if GitHub confirms the fork has no releases; errors do not silently reset version history.
- Added a dedicated fork signing secret name and first-time local certificate pin workflow. No upstream signing key or certificate is reused.
- Removed upstream paired-repository release mirroring from the fork.
- Copilot's Free-only entitlement is not verified by the app. The registry keeps it `unavailable` with `adapter: null` and `verifiedFreeOn: null`; its CLI AI-credit cap is soft and cannot guarantee a hard $0 overage stop. Source adapter prototypes do not make it runnable.
- Added official Antigravity policy notes; no Google OAuth token extraction, proxying, pooling, or account rotation is implemented.

## Focused checks that passed
- Node tests for fork identity, provider registry/router, and release workflow: 25/25.
- Python provider runtime tests: 24/24.
- Python release identity, signing, publish workflow, source identity, and first-release manifest tests: 25/25.
- Patch application: cleanly applies to the supplied Mobile Codex 0.4.8 baseline.
- Python syntax compilation for release/signing helper scripts: passed.

## Checks not certified
- Full `npm test` was attempted under Node v22.16.0. The repository requires Node `>=22.23.4 <23`, `>=24.22.1 <25`, or `>=26.12.1 <27`. The environment also lacks installed `jsdom`; the full suite did not pass and must be rerun with a supported Node version after `npm ci`.
- Android Gradle build was attempted, but the wrapper could not resolve `services.gradle.org` (DNS/network unavailable). No Android SDK is installed in this environment.
- The source archive intentionally excludes generated native libraries and prepared developer-tool payloads. Gradle's `verifyRuntime` blocks builds until the pinned runtime preparation scripts have produced them.
- No APK install, upgrade, runtime, sign-in, or UI test was performed on a physical Galaxy A71.

## Release blockers before an installable APK can be delivered
1. Build in a network-enabled environment with JDK 17, Android SDK platform 35, Build Tools 35.0.0, NDK 28.2.13676358, supported Node, npm dependencies, and Python requirements.
2. Prepare the pinned Android Codex runtime and Termux developer tools using the scripts in `tools/`.
3. Create the fork's GitHub repository and push the source to `main`. The first build without the signing secret uploads a debug-signed test APK and an unsigned release candidate.
4. After device tests, generate a dedicated release keystore, sign the first release candidate, and pin its SHA-256 signer fingerprint using the documented bootstrap command. Store the key only in the GitHub Actions secret `MOBILE_CODEX_FORK_SIGNING_JSON`.
5. Build, install, and test the debug APK side-by-side with the official app. Then validate release signing and updater behavior before publishing.

This is a fork source handoff, **not an APK** and not a claim of production readiness.
