# 05 — UI and UX Specification

## Main navigation
Chat & Agents; Models; Accounts; Workspace; Terminal; Integrations; Sessions/History; Settings. Use a mobile-first drawer/bottom navigation as appropriate. Do not merely reskin the original UI while leaving new capabilities inaccessible.

## Chat & Agents
Conversation list, active session, selected agent, selected model/backend when configurable, streaming, cancel/retry/continue, plan/progress, tool timeline, approval cards, changed-file summary, diff access, clear errors/reconnect.

## Models
Search/filter by provider, free/paid/unknown, capability and modality. Show sourced context/tool support and catalog refresh date. Warn for chat-only models. Never silently substitute a model. Clearly separate agent runtime from model provider.

## Accounts
Provider cards, connection status, add/select/validate/disconnect, active profile, masked secrets, provider-specific limits and unsupported multi-profile state. Do not show a generic Add Account action where unsupported.

## Workspace
Project picker, file tree/search/editor, syntax highlighting, dirty-file indicator, diff, Git status where supported, snapshots, safe delete/move confirmation, large-file handling.

## Terminal
Process/session list, streaming stdout/stderr, input, resize, interrupt, exit status, copy output, working directory, elevated-risk warnings and permission checks. Do not claim desktop-shell compatibility without proof.

## Integrations
MCP server list/health, tool permissions per server/tool, add/remove/configure, built-in vs external tool distinction.

## Status vocabulary
Not installed, Needs login, Ready, Experimental, Unavailable, Error. Ready requires successful health check. Cost/free status is time-sensitive metadata.

## Accessibility/performance
Large tap targets, screen-reader labels, keyboard-safe layout, portrait/landscape support, limited animation, virtualized long transcripts/file lists, preserve drafts and recover after process death where practical.
