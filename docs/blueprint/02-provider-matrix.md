# 02 — Provider Matrix and Integration Policy

## Separate registries
Maintain independent registries for agent runtimes (session, planning, tools, execution) and model backends (inference). Do not list a model-only API as an agent.

## Agent targets
| Agent | Priority | Integration | Account policy |
|---|---|---|---|
| Codex | Primary | Existing official-supported runtime | No application-defined profile-count cap; manual selection and practical storage/runtime limits |
| Antigravity | Primary | Official CLI/ACP/headless path | Multi-profile only if documented and supported |
| GitHub Copilot CLI | Candidate / blocked | Official CLI ACP server (`copilot --acp`) | Adapter source exists, but provider stays unavailable until Free-only entitlement and a hard no-overage control can be verified |
| OpenCode | Primary | ACP over stdio / JSON-RPC | Official provider/auth configuration |
| Claude Code | Optional legacy | Existing official CLI path | Single configured profile in this roadmap |

A registry entry is not proof of a working adapter. UI states must be accurate: planned, experimental, verified, unavailable, disabled.

## Model backend targets
| Backend | Auth/integration | Constraints |
|---|---|---|
| Gemini API | API key / supported API | Free tier varies by model, region, and plan |
| Groq | API key | Per-model rate and token limits |
| OpenRouter | API key | Distinguish free model IDs; catalog and quotas change |
| OpenCode Zen | OpenCode-supported configuration | Catalog and access can change |
| Ollama | Local or remote endpoint | Remote endpoints must be secured |
| OpenAI-compatible | Configurable endpoint and key | Validate actual API compatibility |

## Model capability metadata
Record provider/model IDs, display name, last refresh, context size, modalities, streaming, tool calling, structured output, reasoning, pricing/free status and source timestamp, rate-limit metadata, availability. Unknown values must remain unknown. Never infer tool support from a model name.

## Free status policy
Use free, free_limited, paid, trial, unknown. Store source URL and checked_at. Refresh dynamically. If usage cannot be queried officially, display usage unavailable.

## Adapter contracts
Agent adapter: probe, setup, authenticate, start, initialize, create/load session, prompt, cancel, dispose, health.
Model adapter: validate connection, list models, get capabilities, send/stream, pricing, usage where official, dispose.
Unsupported capabilities return explicit not_supported results.

## Verification gate
Official path and terms reviewed; Android ARM64 runtime works; auth works; prompt/stream/session works; tools pass permission router; file operations and cancellation work; rate limits/errors handled; secrets redacted; automated and on-device tests pass; UI limitations are accurate.

New providers must add meaningful capability. Generic adapters are acceptable only where protocol compatibility is genuinely tested.
