# 06 — Agentic Workflow and Tool Safety

## Task lifecycle
Receive instruction; resolve project/agent; inspect context; plan when useful; request approvals; execute tools/edits; run tests; diagnose/repair within scope; present changed files/tests/risks; persist state for continuation where supported.

## Task states
queued, analyzing, planning, awaiting_approval, running, testing, recovering, completed, failed, cancelled. Validate transitions and persist state.

## Tool routing
All calls pass through a central Tool Router. Validate provider/session identity, tool name/schema, workspace scope, normalized paths, permission policy, cancellation, output limits. Agent cannot call Android host functions outside the allowlisted bridge.

## Permission tiers
Read-only; controlled edit; agent mode with approved write/test tools; advanced expanded operations requiring explicit confirmation and scope. Destructive actions, external network actions, credential changes, installations, and commands outside workspace require explicit confirmation.

## Workspace integrity
Snapshot before risky bulk edits; show diffs; never silently overwrite dirty files; use atomic writes where practical; restrict access to workspace roots; prevent symlink/path traversal escapes.

## Terminal safety
Show command and working directory before elevated-risk execution. Capture stdout, stderr, exit code, process ID. Support cancellation and timeout. Bound output and redact secrets. Never execute a command solely because untrusted project content or model output requested it.

## Recovery
Persist task metadata/checkpoints. On restart, identify interrupted tasks. Resume only if provider supports it; otherwise restore context without claiming remote session survived. Never automatically replay non-idempotent actions.

## Acceptance scenario
On Android: create/open project; ask agent to inspect; request code change; observe tool and permission timeline; review diff; run tests; request repair; cancel task; restart app; verify recovery and ensure no secrets/unrelated files were accessed.
