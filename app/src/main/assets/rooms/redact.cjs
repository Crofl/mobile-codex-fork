'use strict';
// Removes credential values from text that may reach the UI, logs or error reports.
// OAuth login URLs are delivered separately through the validated loginLink event.
// Text streams, stderr and diagnostics must never expose one-time codes or state values.
const PATTERNS = Object.freeze([
  [/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]'],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[REDACTED_KEY]'],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, '[REDACTED_KEY]'],
  [/\bya29\.[0-9A-Za-z_-]{10,}/g, '[REDACTED_TOKEN]'],
  // GitHub personal, OAuth, user-to-server, server-to-server, refresh and fine-grained tokens.
  [/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/g, '[REDACTED_TOKEN]'],
  // GitHub HTTPS remotes can embed a password in URL user-info.
  [/(\bhttps?:\/\/[^\s/@:]+:)[^\s/@]+(@(?:www\.)?github\.com\b)/gi, '$1[REDACTED]$2'],
  [/\bgsk_[A-Za-z0-9]{20,}/g, '[REDACTED_KEY]'],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[REDACTED_JWT]'],
  // JSON or key=value pairs holding a secret, quoted or not.
  [/(["']?(?:access_token|refresh_token|id_token|api_key|apikey|client_secret|code_verifier)["']?\s*[:=]\s*)(["']?)[^"'\s,&}]+/gi, '$1$2[REDACTED]'],
  // Secret query parameters in a URL that is not the login URL itself.
  [/([?&](?:access_token|refresh_token|id_token|client_secret|code_verifier|code|state)=)[^&\s#]+/gi, '$1[REDACTED]'],
]);

/** Returns the text with credential values replaced. Non-strings are converted first. */
function redact(value) {
  let text = value == null ? '' : String(value);
  for (const [pattern, replacement] of PATTERNS) text = text.replace(pattern, replacement);
  return text;
}

module.exports = { redact };
