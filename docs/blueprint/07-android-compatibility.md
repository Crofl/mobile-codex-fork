# 07 — Android Compatibility Specification

## Reference target
Samsung Galaxy A71; Android 10 or newer according to manifest/runtime support; arm64-v8a; no root; no laptop for normal use. Existing PRoot/runtime boundary may be retained only after compatibility and security review.

## Executable requirements
Validate ARM64 architecture, Android/PRoot compatibility, libc/linker behavior, permissions, disk/RAM footprint, provenance, checksum, licensing and redistribution rights. A Linux ARM64 binary is not automatically Android-compatible.

## Process lifecycle
Explicit environment and working directory; capture stdout/stderr without deadlocks; cancellation/timeouts; exit monitoring; bounded child processes; cleanup temporary/stale processes; respect background execution/battery restrictions.

## Resource profiling
Measure peak/idle RAM, CPU, storage, startup latency, time-to-first-token, battery, low-memory kills, large repositories and transcripts. Establish budgets from A71 baseline measurements, not guesses or desktop results.

## Network/offline
TLS only; never disable certificate validation. Timeouts, backoff and rate-limit handling. Do not blindly retry non-idempotent actions. Local editor/workspace remain usable offline. Secure remote Ollama endpoints.

## Runtime updates
Verify origin, checksum, version and compatibility before execution. Provide recovery from failed runtime updates. Keep app/runtime compatibility explicit.

## Device acceptance
Install/launch; login each verified agent; run short coding task; editor/terminal; background/foreground; network loss; cancel; low-memory recovery; inspect storage/logs; reinstall and data-retention behavior.
