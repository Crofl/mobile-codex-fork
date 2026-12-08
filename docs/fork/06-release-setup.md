# Fork release setup

## Identity
- Android application ID: `dev.mobilecodex.fork`
- Java namespace: `dev.mobilecodex.app` (intentionally unchanged; this is not the Android package identity)
- Display name: `Mobile Codex Fork`
- Initial version: `0.1.0` / `versionCode 1`

## First build and owner configuration
1. Create a new GitHub repository for the fork and push this source to its `main` branch. The first build without a signing secret builds a debug APK and an unsigned release candidate and uploads both as Actions artifacts. It does not publish a release.
2. Download `app-debug.apk` from the Actions artifact, install it alongside the official app, and test sign-in, account switching, workspace isolation, Linux runtime, CLI, and updater rejection paths.
3. In app Settings → Updates, enter the fork's GitHub repository as `owner/repository`. The app has no upstream update default.

## Dedicated release signing
4. Generate a dedicated Android release keystore on a trusted computer. Back it up offline in at least two secure locations. Never commit it or send it in chat.
5. Download `app-release-unsigned.apk` from the first Actions artifact. Prepare a local JSON credential value with fields `keystoreBase64`, `keyAlias`, `storePassword`, and `keyPassword`, then run:

   ```bash
   export MOBILE_CODEX_FORK_SIGNING_JSON='{"keystoreBase64":"...","keyAlias":"...","storePassword":"...","keyPassword":"..."}'
   python3 tools/sign_ci_apk.py --apk app-release-unsigned.apk --build-tools "$ANDROID_HOME/build-tools/35.0.0" --bootstrap-pin
   ```

   This signs the candidate and pins its SHA-256 certificate fingerprint in `tools/release-policy.json`. Commit only the policy fingerprint, never the keystore or credential JSON.
6. Add GitHub Actions secret `MOBILE_CODEX_FORK_SIGNING_JSON` with the same four fields. The secret's keystore must match the pinned fingerprint. Do not use the upstream app's key.
7. Push the pinned policy to `main` and run the Android workflow again. It will sign the release APK, validate its package/version/ABI/signature, and publish to this fork repository. Keep Actions `contents: write` permission enabled.

## First release
The workflow calls `tools/ensure_previous_manifest.py`. It creates a `versionCode=0` baseline only when GitHub confirms the fork has no releases. If releases exist but the update manifest is missing or invalid, it fails closed. Authentication and network errors are never treated as an empty release history.

## Runtime prerequisites
The source archive does not contain generated runtime payloads. GitHub Actions prepares the pinned Codex Android runtime and Termux developer tools using the scripts in `tools/`. Local builds require JDK 17, Android SDK platform 35, Build Tools 35.0.0, NDK 28.2.13676358, supported Node, npm dependencies, Python 3, and the Python requirements in `tools/`.
