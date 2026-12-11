# 02 Provider matrix (Phase 2, preliminary)

Status: **desk research, not signed off.** The spec requires each row to be checked against the official source and approved by the owner. Dates below are when the search results were read (December 2026). Search snippets were not treated as proof.

| Candidate | Agent path | Free access | Registry status | Evidence and open point |
|---|---|---|---|---|
| Claude Code (`claude`) | CLI, in app | Not re-verified | experimental, legacy, enabled | Shipped in 0.4.8. Official docs: docs.claude.com (Claude Code). |
| Antigravity (`agy`, Gemini) | CLI, in app | Not re-verified | experimental, legacy, enabled | Shipped in 0.4.8. Gemini CLI free-tier status is unclear. Google is steering users to Antigravity. Terms for third-party use are disputed (see 04). |
| GitHub Copilot | Official Copilot CLI ACP source adapter | Free plan/entitlement cannot be proven by the app; the CLI's AI-credit cap is soft and is not a hard $0 overage stop. | **unavailable** | Adapter prototype and isolated CLI home exist, but the provider is not registered as runnable and cannot be enabled. Keep unavailable until a hard no-overage guard and Free-only entitlement can be enforced. Sources: https://docs.github.com/en/copilot/get-started/cli-quickstart and https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference |
| OpenCode | Official CLI via ACP (`opencode --acp`) | Usage/free status not inferred; account may use paid providers | experimental, opt-in only | ACP adapter and Mobile MCP bridge are implemented; remains `enabledByDefault: false` pending official ARM64 CLI + PRoot and A71 acceptance. Source: https://opencode.ai/docs/cli/acp/ |
| Mistral | CLI (Vibe) | Not verified | planned | Official free agent path not confirmed. |
| Groq | API only | API free tier exists | planned | An API key is not an agent CLI, so there is no agent path to verify. |
| Qwen Code | CLI | Not verified | planned | No current official free agent entitlement has been verified for this app. |

Rules applied (from the spec): no provider is enabled by default unless verified-free with a date and an official docs link. Planned and unavailable providers are not registered with runnable adapters; source prototypes may exist, but the registry rejects attaching an adapter to those states.

Next steps before any new adapter: official docs check for each row, a free-access test with a real account, and a written sign-off by the owner. For Copilot specifically, enforce a hard stop at the Free allowance and never allow usage-based billing.

## Official policy check (8 Dec 2026)

- Google Antigravity's official FAQ says the **unmodified** Antigravity CLI may be run in headless mode through supported interfaces, including a third-party UI or as a tool/subagent. It separately prohibits direct use of Antigravity OAuth entitlements outside the official runtime, modifying/bypassing the runtime, using the harness as a raw model proxy, and sharing/pooling/reselling entitlements.
- The additional Terms of Service §6 contain the same restriction and warn of possible Antigravity access suspension.
- Therefore this fork may retain the existing single-account, unmodified `agy` CLI integration only as a supported CLI invocation, and must not inspect or export Google OAuth tokens, create a token proxy, bypass the runtime, or rotate/pool Google accounts. Multi-account Google/Antigravity is deliberately not implemented.
- Official references: https://antigravity.google/docs/faq/ and https://www.antigravity.google/terms
- Google Workspace / Education account terms may differ where an administrator has accepted separate Gemini Enterprise / Workspace terms. That does not establish permission to pool or rotate consumer Antigravity entitlements.

## Additional free providers

- Mistral's current pricing page describes a Free tier with limited Vibe coding sessions, while its Vibe product FAQ describes free usage as basic/simple tasks and positions the full agentic coding CLI experience in higher plans. This is not enough evidence to classify Vibe CLI as a stable, fully-free agent provider for this app. Keep disabled pending a first-party CLI entitlement and integration test on a Free account.
- GitHub Copilot CLI is available across Copilot plans, but this does not prove that a given account is Free-only or prevent paid overage. Its source adapter and Mobile MCP bridge are prototypes, but the registry deliberately marks Copilot `unavailable` until a hard $0 overage stop and Free-only entitlement can be enforced. Do not enable flex/paid overage.
- OpenCode ACP is implemented as an experimental opt-in path; it is not classified as verified-free and stays disabled by default pending Android ARM64/PRoot and Galaxy A71 acceptance.
- Groq and Qwen remain disabled until their official documentation confirms a suitable no-cost agent route.
- Reference for Mistral's current plan distinctions: https://mistral.ai/pricing/ and https://mistral.ai/products/vibe/
