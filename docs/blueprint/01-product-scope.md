# 01 — Product Vision and Scope

## Product definition
Mobile Codex Custom is an Android-first unified coding workspace. Users select an agent and compatible model/backend, connect accounts through official flows, manage projects, execute commands, review changes, and approve agent actions in one app.

## Environment
- Android ARM64; Samsung Galaxy A71 is the reference device.
- No root or laptop required for normal use.
- Network providers fail clearly when offline; local editor/workspace remain usable.
- External model servers are optional.

## Locked agent scope
Primary: OpenAI Codex; Google Antigravity; GitHub Copilot CLI; OpenCode via ACP.
Optional legacy: Claude Code for users with legitimate access. No dedicated Claude multi-account scope. Do not remove existing working features without migration.

## Locked model backend scope
Gemini API / AI Studio; Groq; OpenRouter; OpenCode Zen where available; Ollama local/remote; generic OpenAI-compatible endpoint.
Free/paid status belongs to a model, account, plan, and time. It is not a permanent provider guarantee.

## Product capabilities
Core: unified streaming chat; separate agent and model selection; workspace/file explorer; editor and diff; integrated terminal; MCP/tools; centralized permissions; secure account profiles; provider health; model catalog; cost/free metadata; custom updater.
Advanced: multi-step tasks; progress and tool timeline; authorized test execution; interruption recovery; snapshots; Git status/diff; free-model discovery and cost guard.

## Scope boundaries
No quota rotation, entitlement pooling, hidden paid fallback, permanent free guarantee, unsupported model capabilities, mandatory local LLM on A71, or unofficial credential access.

## Definition of done
Each primary agent passes Android acceptance tests; initial model backends work through supported paths; account and permission flows are secure; workspace and terminal work; update integrity is tested.
