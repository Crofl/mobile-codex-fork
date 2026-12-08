# 04 Release, signing, and policy blockers (Phases 5 and 10)

## Blocked in this sandbox
- Android SDK, Gradle distribution, Google Maven, and Maven Central are not reachable. The APK cannot be built or run on a device here. Device checks (for example, on the Galaxy A71 used by the spec) must be done by the owner.
- No release keystore. Signing is not configured in `app/build.gradle` and is not touched by this work.

## Policy (Phase 5)
- Community reports on Google's developer forum discuss whether invoking the official Antigravity CLI (`agy --print`) from third-party tools is acceptable use. Some quoted ToS language restricts using third-party tools to access the service. **These quotes were read secondhand and must be checked against the official terms by the owner.**
- Until that check is done, Phase 5 (multi-account Google/Antigravity profiles) is not implemented.

## Release identity decisions (owner)
- applicationId, versionCode (83), and versionName (0.4.8) are unchanged. A fork signed with a different key cannot update an official install. A new applicationId installs side by side. Choose one before any release.
