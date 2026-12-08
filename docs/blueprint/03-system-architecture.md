# 03 — System Architecture

## Layers
1. Android Native Host: lifecycle, filesystem boundary, process launch, secure storage, updater.
2. Web UI: chat, agent/model selection, accounts, workspace, terminal, integrations, settings.
3. Agent Runtime: provider-specific lifecycle and protocol adapters.
4. Model Backend: catalog, requests, streaming, pricing/usage metadata.
5. Core Services: sessions, tasks, tools, MCP, permission, health, cost guard.
6. Workspace Services: file operations, diff, Git, terminal, snapshots.
7. Diagnostics: redacted logs, metrics, test harness, recovery.

## Existing foundation to audit and preserve
Engine.java; AgentBridge.java; AccountProfiles.java; provider-registry.cjs; provider-router.cjs; providers.cjs; service.cjs; provider-runtime.py; ACP transport/client; MCP and permission logic. Refactor incrementally; avoid duplicate session/auth/permission implementations.

## Agent runtime interface
Define a versioned contract: descriptor, probe, install/update, begin/complete auth, start, initialize, create/load session, prompt, cancel, dispose, health. Return typed results and stable error codes. Declare optional capabilities explicitly.

## Model backend interface
Validate connection, list models, get capabilities, send request, stream request, get pricing, get usage where officially available, dispose. Bind an agent to an external model only when the agent supports it; never override native entitlements through unofficial injection.

## Protocol boundaries
Use ACP where officially supported; isolate native CLI protocols in their adapters; use dedicated HTTP adapters for APIs; MCP is the tool extension boundary. Native host bridge must expose a narrow allowlisted RPC surface. Web UI must not launch arbitrary commands or read arbitrary private files.

## Persistence
Persist provider descriptors, capability metadata, non-secret profile metadata, session/task state, workspace references, approval decisions, model catalog cache, updater metadata. Store secrets separately in encrypted app-private storage. Use schema migrations and atomic writes where practical.

## Error/resource isolation
Timeouts, cancellation, bounded output, process monitoring, structured errors, redacted diagnostics, and recovery are required. Bound concurrent processes/requests, transcript memory, and tool output. Clean idle processes and respect Android lifecycle restrictions.

## Extensibility
Validate declarative provider registrations. Feature flags may hide experimental adapters but must not bypass verification. Version contracts and test compatibility before enabling adapters.
