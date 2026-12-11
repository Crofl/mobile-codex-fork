# Fork handoff — independent APK identity

## Confirmed design
- The fork uses Android application ID `dev.mobilecodex.fork`; the Java namespace remains `dev.mobilecodex.app` to avoid a risky package-wide source rename.
- Android label: `Mobile Codex Fork`. It can be installed beside the upstream app.
- Initial fork version: `0.1.0` / versionCode `1`. Future releases must increase both version and versionCode.
- Update repository is intentionally blank by default. The upstream diagnostic relay is also disabled until the fork has its own endpoint; reports are not sent to the upstream maintainer. Set the fork's public GitHub repository in Settings → Updates; the app must never silently query the upstream app's release channel.
- Upstream runtime source/artifact URLs remain pinned in the runtime lock because they are build inputs, not the fork's app update channel.
- Dedicated release signing key is required. No upstream private signing key or certificate is reused. `tools/release-policy.json` intentionally has an empty certificate pin until the owner provisions a fork key and pins its SHA-256 fingerprint.

## Build readiness
- The source archive does not contain prepared native runtime outputs under `app/src/main/jniLibs/arm64-v8a` or prepared `app/src/main/assets/devtools`. Gradle `verifyRuntime` blocks APK builds until the pinned Codex runtime and Termux developer-tool runtime are prepared.
- A debug APK can be built after runtime preparation and Android SDK/Gradle dependencies are available. It is not a production update artifact.
- Production release additionally requires `MOBILE_CODEX_FORK_SIGNING_JSON`, a pinned certificate fingerprint, a GitHub repository with Actions enabled, and a published previous-release manifest for updates after the first release.

## Not certified by this source-only handoff
- Google/Antigravity multi-account remains blocked pending official policy/CLI verification.
- GitHub Copilot remains `unavailable` in the provider registry (`adapter: null`, `verifiedFreeOn: null`). The app cannot verify a Free-only entitlement or enforce a hard $0 overage stop; the CLI AI-credit cap is soft. Source prototypes do not make Copilot a runnable provider. Mistral, Groq and Qwen remain planned/unavailable pending a qualifying provider path.
- Codex profile management has no fixed maximum number of saved profiles; practical device storage and runtime capacity apply.
- No APK install, device test, or release-signature validation has yet occurred.

## Safe first build
1. Run `python3 tools/prepare_runtime.py`.
2. Prepare native runtime and development tools using the exact pinned recipes in `tools/prepare_devtools.py` and `tools/build_native.py`.
3. Install Android SDK platform 35, Build Tools 35.0.0, NDK 28.2.13676358, JDK 17, and Gradle wrapper 8.13.
4. Run `./gradlew assembleDebug testDebugUnitTest lintDebug`.
5. Install the debug APK alongside the upstream app and test sign-in, project/workspace isolation, runtime, CLI, and updater rejection behavior.
6. Before production, provision a dedicated release key, build a release APK once, obtain the SHA-256 certificate fingerprint using `apksigner verify --print-certs`, pin it in `tools/release-policy.json`, and store the matching credentials only in GitHub Actions secret `MOBILE_CODEX_FORK_SIGNING_JSON`. Never commit the key.
