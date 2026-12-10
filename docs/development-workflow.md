# Development workflow: ChatGPT + GitHub (Android-first)

This repository is maintained directly through ChatGPT's connected GitHub access. The workflow is designed for an Android-only maintainer; no local PC, Codex Cloud, or local Git installation is required for ordinary repository edits.

## Non-negotiable product constraints

- Follow the approved fork blueprint and the current provider/security matrix in docs/fork/.
- Keep the fork identity and dedicated update/release channel.
- Codex account profiles and provider account profiles have no application-defined fixed count ceiling. Storage and runtime capacity are the only limits. Never reintroduce the former seven-profile ceiling or replace it with another fixed number.
- Keep credentials private, account selection explicit, and provider capabilities honest. Do not implement quota pooling, automatic account rotation, silent paid fallback, or unverified provider claims.
- Experimental providers remain disabled/unavailable until their runtime, permissions, security and physical-device acceptance gates pass.

## Work cycle

1. Read the current state once per batch. Inspect the latest main SHA, open PRs, changed paths, recent CI runs, and only the design documents/files relevant to the batch. Reuse these findings rather than repeating a full repository audit after every message.
2. Create one focused branch from current main. Use a descriptive prefix such as fix/, feat/, test/, docs/, or chore/. Never edit main directly for feature work.
3. Write a batch plan before editing. Group changes by one outcome and dependency boundary. Keep independent work separate; avoid two concurrent edits to the same file. Prefer one cohesive multi-file patch over a sequence of tiny commits.
4. Implement with narrow scope. Preserve upstream behavior unless the approved fork plan explicitly changes it. Update code, tests, and documentation together. Do not mix unrelated refactors into a feature batch.
5. Run the cheapest relevant checks first. Run focused unit tests and static/source checks before the full Android pipeline. Do not rerun already-green independent checks unless inputs changed.
6. Run required CI on the exact PR head SHA. The Android workflow is the release gate: UI/source checks, Node tests, Python tests, responsive browser checks, Android debug/release builds, unit tests, lint, instrumentation packaging, and project-transfer interoperability as configured in .github/workflows/android.yml.
7. Diagnose failures from job steps/logs. Fix the cause on the same branch, then rerun failed jobs or the necessary workflow. Do not label a task complete based on a queued or partial run.
8. Review the diff and acceptance criteria. Check scope, secrets, permissions, migration/recovery behavior, provider availability, accessibility, and regressions. Confirm the profile-unlimited regression test still passes.
9. Merge only after verification. Required checks must be completed and green on the current PR head SHA; no unresolved blocking review comments; mergeability must be true. Keep experimental/device-gated work in draft until the documented acceptance is complete. Never merge merely to clear a queue.
10. Update the handoff note. Record branch, commit SHA, files changed, tests/results, blockers, user actions required, and the next smallest batch. Then continue with the next independent task.

## Parallelism and speed rules

- Parallelize read-only discovery, independent test analysis, and review of disjoint modules.
- Do not parallelize writes to the same file, shared build configuration, provider registry, or release workflow.
- Avoid full-tree scans on every turn. Use GitHub tree and commit metadata once, then fetch only changed/relevant files.
- Prefer one batch per outcome, with tests and docs included, rather than one chat turn per file.
- Reuse a successful CI result only when the workflow's own input/commit rules confirm that the tested source is identical.
- Keep a single active implementation PR per tightly coupled feature area. Rebase/update it when main advances; do not create duplicate PRs for the same outcome.

## Merge and release gates

- CI must be green on the exact head SHA being merged.
- Review the PR diff and changed-file list; verify no credentials, signing material, private logs, or local paths are committed.
- Verify product acceptance tests, including at least 129 distinct Codex profiles and no fixed cap in provider profile storage/registry.
- For ACP/OpenCode/Copilot and other experimental agents, require protocol tests, permission-boundary/security review, ARM64/PRoot validation and real Samsung Galaxy A71 acceptance before enabling or merging activation behavior.
- A production release additionally requires the owner-managed MOBILE_CODEX_FORK_SIGNING_JSON secret and verification against the dedicated fork signing certificate. CI success without this secret does not mean a signed release is ready.
- Never auto-merge runtime update PRs. Inspect runtime compatibility, APK installation, login, model discovery, conversation resume and provider regressions first.

## Status report format

Every completed batch reports outcome, branch/commit/PR links, exact tests and results, verified blockers, and whether the user must do anything on Android or in GitHub settings/secrets.

The default is to continue to the next independent batch after a successful verification. Stop and ask only when a decision, credential/secret, permission, or physical-device action is genuinely required from the owner.
