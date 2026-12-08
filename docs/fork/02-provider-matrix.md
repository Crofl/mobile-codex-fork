# 02 Provider matrix (Phase 2, preliminary)

Status: **desk research, not signed off.** The spec requires each row to be checked against the official source and approved by the owner. Dates below are when the search results were read (December 2026). Search snippets were not treated as proof.

| Candidate | Agent path | Free access | Registry status | Evidence and open point |
|---|---|---|---|---|
| Claude Code (`claude`) | CLI, in app | Not re-verified | experimental, legacy, enabled | Shipped in 0.4.8. Official docs: docs.claude.com (Claude Code). |
| Antigravity (`agy`, Gemini) | CLI, in app | Not re-verified | experimental, legacy, enabled | Shipped in 0.4.8. Gemini CLI free-tier status is unclear. Google is steering users to Antigravity. Terms for third-party use are disputed (see 04). |
| GitHub Copilot | Official Copilot CLI (`copilot -p`, JSONL output) | **Yes, limited**: Free plan includes limited chat/agent use via monthly AI credits; no paid overage will be enabled. | verified-free, adapter pending | Official CLI is available across plans and supports programmatic prompts, JSONL output and permission-scoped tools. App adapter + Mobile MCP bridge not implemented/tested. Sources: https://docs.github.com/en/copilot/get-started/cli-quickstart and https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-programmatic-reference |
| Mistral | CLI (Vibe) | Not verified | planned | Official free agent path not confirmed. |
| Groq | API only | API free tier exists | planned | An API key is not an agent CLI, so there is no agent path to verify. |
| Qwen Code | CLI | Not verified | planned | No current official free agent entitlement has been verified for this app. |

Rules applied (from the spec): no provider is enabled by default unless verified-free with a date and an official docs link. Planned and unavailable providers have no adapter, and the registry rejects any attempt to give them one.

Next steps before any new adapter: official docs check for each row, a free-access test with a real account, and a written sign-off by the owner. For Copilot specifically, enforce a hard stop at the Free allowance and never allow usage-based billing.

## Official policy check (8 Dec 2026)

- Google Antigravity's official FAQ says the **unmodified** Antigravity CLI may be run in headless mode through supported interfaces, including a third-party UI or as a tool/subagent. It separately prohibits direct use of Antigravity OAuth entitlements outside the official runtime, modifying/bypassing the runtime, using the harness as a raw model proxy, and sharing/pooling/reselling entitlements.
- The additional Terms of Service §6 contain the same restriction and warn of possible Antigravity access suspension.
- Therefore this fork may retain the existing single-account, unmodified `agy` CLI integration only as a supported CLI invocation, and must not inspect or export Google OAuth tokens, create a token proxy, bypass the runtime, or rotate/pool Google accounts. Multi-account Google/Antigravity is deliberately not implemented.
- Official references: https://antigravity.google/docs/faq/ and https://www.antigravity.google/terms
- Google Workspace / Education account terms may differ where an administrator has accepted separate Gemini Enterprise / Workspace terms. That does not establish permission to pool or rotate consumer Antigravity entitlements.

## Additional free providers

- Mistral's current pricing page describes a Free tier with limited Vibe coding sessions, while its Vibe product FAQ describes free usage as basic/simple tasks and positions the full agentic coding CLI experience in higher plans. This is not enough evidence to classify Vibe CLI as a stable, fully-free agent provider for this app. Keep disabled pending a first-party CLI entitlement and integration test on a Free account.
- GitHub Copilot Free is now confirmed to include limited CLI agent usage through included AI credits. Its app adapter, MCP bridge, and hard stop at free quota still need implementation and tests; it remains disabled in the app until then. Do not enable flex/paid overage. Groq and Qwen remain disabled until their official documentation confirms a suitable no-cost agent route.
- Reference for Mistral's current plan distinctions: https://mistral.ai/pricing/ and https://mistral.ai/products/vibe/
