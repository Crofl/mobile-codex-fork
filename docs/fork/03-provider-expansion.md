# Provider expansion plan

Status: implementation plan, not a claim that every provider is already available in the app.

## Goals

- Codex account profiles: no application-defined maximum; practical device storage and runtime capacity are the only limits.
- Add provider choices beyond Claude Code, Codex and Antigravity.
- Make multi-account a provider capability, not a special-case Codex feature.
- Keep credentials inside private Linux homes or Android-private storage. Never send tokens to the web UI, project workspace, logs, diagnostics, or Git.
- Make account selection explicit. Do not silently rotate accounts or pool consumer quotas.

## Provider priorities

| Priority | Provider path | Why it expands choice | Multi-account approach | Current state |
|---|---|---|---|---|
| P0 | Codex / ChatGPT | Existing integration | Existing isolated profile snapshots; no fixed count cap | Cap removal is covered by regression tests |
| P1 | OpenCode V2 via ACP | One adapter can expose many model vendors and local/OpenAI-compatible endpoints | V2 supports multiple saved accounts per provider with explicit list/switch/rename/logout; one selected account is active at a time | Candidate; pin and test V2 CLI on ARM64 before enabling. Do not silently fall back to V1, whose account behavior differs |
| P1 | Antigravity CLI | Existing Gemini agent path | Separate per-account Gemini homes and explicit user-selected sign-in; no account pool or automatic rotation | Existing single-account adapter; multi-account not implemented |
| P1 | GitHub Copilot CLI | Free-only entitlement cannot be verified by the app; the CLI AI-credit cap is soft and is not a hard $0 overage stop | Separate isolated provider home per saved sign-in; explicit selection only; no automatic rotation; do not expose until a hard no-overage guard is enforceable | Source adapter prototype and isolated CLI home exist, but the registry sets `adapter: null`, `status: unavailable` and `verifiedFreeOn: null`; not runnable until Free-only entitlement and a hard $0 overage stop can be enforced |
| P2 | Qwen Code | Supports Qwen subscription, ModelStudio, third-party and custom providers | Per-account .qwen home/config | Candidate; no app adapter |
| P2 | Mistral Vibe | Official coding CLI and ACP path; Free plan has limited coding sessions | Per-account Vibe config/home | Candidate; plan limitations must be shown |
| P2 | Generic OpenAI-compatible endpoint | Opens Groq, OpenRouter, DeepSeek, Cerebras, Together, local servers and other compatible endpoints | Multiple named endpoint/key profiles, each isolated and manually selected | Candidate; no app adapter |

## OpenCode implementation constraints

- Target the documented OpenCode V2 CLI, not the older V1 package. The current V2 provider CLI documents saved accounts per provider and explicit account activation through `auth list`, `auth switch`, and `auth logout`.
- Use the official `opencode acp` child process as the integration boundary. ACP uses newline-delimited JSON-RPC over stdin/stdout and can reuse OpenCode's configured provider credentials. The host must implement session lifecycle, prompt/tool updates, cancellation and permission-gated Mobile MCP tools.
- Before exposing the provider, verify the pinned V2 release installs and executes on Android's ARM64 Linux guest, model discovery works, account switching persists, and no provider credential or workspace path leaks through ACP events/logs.
- Never enable the third-party automatic account-rotation plugin. Use only OpenCode's explicit account selection.

## Multi-account architecture

1. Introduce a provider-account record with a random opaque ID, provider ID, user label, auth method, status and selected flag. Do not store raw credentials in this record.
2. Give each account a separate provider home/config directory. For Antigravity, use a distinct GEMINI_HOME/Gemini directory for each account, following the same isolation principle documented by OpenBot.
3. Route login, health check, model discovery and agent process through the selected account's home. A process must never inherit another account's environment.
4. Expose Add account, Rename, Select, Re-authenticate and Remove in the provider settings UI. Show which account an agent/session uses.
5. Refuse to switch or remove an account while its agent is actively running. Stop and confirm the exact process before switching.
6. No automatic quota rotation, credential sharing, hidden account pooling or unattended use of consumer OAuth accounts. A user explicitly selects an account for an interactive session. API-key profiles may be selected manually; paid API use must display its billing nature.

## Antigravity policy guardrails

OpenBot's architecture documents separate Gemini homes per account and explicitly excludes Gemini from automatic account pools. This fork should copy the isolation pattern, not quota pooling. Google forum guidance for personal Antigravity OAuth also warns against unattended automation, multi-agent use and credential rotation/sharing. Until Google publishes clearer terms for this exact flow, keep account use interactive, user-selected and non-pooled; do not implement automatic failover between Google accounts.

## Acceptance tests

- Save at least 129 distinct Codex profiles without an application-defined count cap.
- Two accounts for the same provider can log in without overwriting one another.
- Model discovery and each run use the selected account home only.
- Switching is blocked while the old account has an active process.
- Logs, events, diagnostics and UI payloads never contain tokens, API keys or raw auth files.
- Restart and interrupted-login recovery restore the previously selected account.
- Providers without an implemented adapter remain hidden or clearly marked unavailable; never advertise a planned provider as usable.

## OpenCode V2 protocol boundary

**OpenCode V2 is the product/CLI major version; it does not mean ACP protocol version 2.** OpenCode's documented ACP endpoint speaks ACP protocol version 1 over newline-delimited JSON-RPC on stdio. The OpenCode adapter must therefore construct `AcpClient` with `protocolVersion: 1` explicitly. Do not rely on the generic client's current default or attempt ACP v2 negotiation with OpenCode.

Required OpenCode V2 integration sequence:

1. Install a pinned, official OpenCode V2 ARM64 build inside the app-owned Linux guest; verify the binary, libc compatibility, and checksum before exposing installation as complete.
2. Run login through the documented `opencode acp --login` terminal flow after advertising the ACP v1 client capability `auth.terminal: true`. Treat exit status 0 as successful login, then start a fresh `opencode acp` process and send `initialize` again. Do not send the terminal `opencode-login` method to ACP's `authenticate` request. Account listing and switching must use only documented `opencode auth list`, `opencode auth switch`, and `opencode auth logout` commands.
3. Launch the official `opencode acp` process with stdin/stdout reserved for ACP JSON-RPC and stderr captured separately. Never merge stderr into the protocol stream.
4. Negotiate ACP v1, create sessions with an absolute workspace cwd, and route session updates, prompt completion, cancellation, and session/load replay according to the v1 capability response.
5. For ACP v1, pass the app-owned `mobile-mcp.py` relay as a stdio MCP server using the v1 shape `{name, command, args, env}` (do not add the v2-only `type: "stdio"` discriminator). The relay forwards calls to the existing loopback HTTP endpoint, which retains the Android workspace lease, per-tool approval, read-only mode, and write-slot checks. Do not expose raw filesystem or shell tools as a shortcut. Keep the provider disabled until an end-to-end ACP session proves this permission path.
6. Add mock-process tests and an ARM64 PRoot smoke test for install, auth, model discovery, prompt, cancellation, process shutdown, and credential/log redaction before registering an app adapter.

The OpenCode ACP adapter and Mobile MCP permission bridge are implemented and exposed as experimental opt-in (`enabledByDefault: false`). CLI login/runtime compatibility, exact tool-boundary behavior, ARM64/PRoot and Galaxy A71 acceptance remain outstanding; OpenCode is not classified as verified-free and must not be enabled by default.
