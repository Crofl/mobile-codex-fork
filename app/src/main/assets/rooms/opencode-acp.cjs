'use strict';

const path = require('node:path');
const { AcpClient } = require('./acp-client.cjs');

const OPEN_CODE_CLIENT_CAPABILITIES = Object.freeze({
  auth: Object.freeze({ terminal: true }),
});

function buildOpenCodeAcpLaunch(binary, { login = false, printLogs = false } = {}) {
  if (typeof binary !== 'string' || !path.isAbsolute(binary) || binary.includes('\0')) {
    throw new TypeError('OpenCode executable must be an absolute path');
  }
  const args = [];
  if (printLogs) args.push('--print-logs');
  args.push('acp');
  if (login) args.push('--login');
  return Object.freeze({ command: binary, args: Object.freeze(args) });
}

function buildOpenCodeMobileMcpServer({ python = '/usr/bin/python3', script = '/workspace/mobile-mcp.py', config = '/workspace/run.json' } = {}) {
  for (const [label, value] of [['Python executable', python], ['MCP relay script', script], ['private config', config]]) {
    if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\\0')) {
      throw new TypeError('OpenCode ' + label + ' must be an absolute path');
    }
  }
  return Object.freeze({
    name: 'mobile',
    command: python,
    args: Object.freeze([script, config]),
    env: Object.freeze([]),
  });
}

function createOpenCodeAcpClient(child, options = {}) {
  const cwd = options.cwd || '/workspace';
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || cwd.includes('\0')) {
    throw new TypeError('OpenCode workspace must be an absolute path');
  }
  return new AcpClient(child, {
    ...options,
    cwd,
    protocolVersion: 1,
    clientCapabilities: OPEN_CODE_CLIENT_CAPABILITIES,
  });
}

module.exports = {
  OPEN_CODE_CLIENT_CAPABILITIES,
  buildOpenCodeAcpLaunch,
  buildOpenCodeMobileMcpServer,
  createOpenCodeAcpClient,
};
