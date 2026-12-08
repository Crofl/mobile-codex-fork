'use strict';
// Pure rules for tools an invited agent calls through the mobile MCP server.
// Order matters and matches the original providers.cjs behavior exactly.
const READ_TOOLS = new Set(['mobile_read', 'mobile_list', 'mobile_search', 'mobile_phone_status', 'mobile_phone_apps', 'mobile_phone_screen']);

function classify(toolName) {
  return READ_TOOLS.has(toolName) ? 'read' : 'mutating';
}

/**
 * Decides whether one tool call may proceed before any approval is asked.
 * Returns {ok:true, kind, needsApproval} or {ok:false, code, message}.
 * A provider that cannot guarantee a limit is refused, never silently allowed.
 */
function checkToolCall({ roomMode, approvalMode = 'ask', providerId, nativeAutoReview = false, toolName }) {
  if (roomMode === 'chat') return deny('chat-room', '대화 전용 방에서는 도구를 사용할 수 없습니다.');
  const kind = classify(toolName);
  if (kind === 'mutating' && roomMode !== 'write') return deny('read-only-room', '읽기 전용 방에서는 수정·실행할 수 없습니다.');
  if (kind === 'mutating' && approvalMode === 'auto-review' && (providerId !== 'claude' || !nativeAutoReview))
    return deny('auto-review-inactive', '공급자의 자동 검토가 활성화되지 않았습니다.');
  return { ok: true, kind, needsApproval: kind === 'mutating' };
}

function deny(code, message) { return { ok: false, code, message }; }

module.exports = { READ_TOOLS, classify, checkToolCall };
