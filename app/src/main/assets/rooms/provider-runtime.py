#!/usr/bin/env python3
"""Run official CLIs in Mobile Codex's private Linux guest, never external Termux.

No project directory is mounted here. All project/phone access goes through
mobile-mcp.py and the Android host's per-turn scope and approval checks.
"""
import argparse
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import sys
import time

LIMIT = 2 * 1024 * 1024
SAFE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$')
# Together under providers.cjs' probe limit, whatever each step costs on a slow phone.
PROBE_SECONDS = 100
STEP_SECONDS = 30
SLOW_REASON = '계정 상태를 확인하지 못했습니다. 로그인이 끊긴 것은 아닐 수 있으니 잠시 뒤 상태 확인을 다시 눌러 주세요.'
SIGNED_OUT = re.compile(r'authentication required|unauthenticated|not (?:logged|signed)[- ]?in|\bplease (?:sign|log)[- ]?in\b|\b(?:sign|log)[- ]?in (?:first|required)\b', re.I)
NETWORK_FAILURE = re.compile(r'network|timed? ?out|unreachable|ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT', re.I)

def emit(**value):
    print(json.dumps(value, ensure_ascii=False), flush=True)

def write_json(file, value):
    file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = file.with_suffix('.tmp')
    temp.write_text(json.dumps(value), encoding='utf-8')
    temp.chmod(0o600)
    temp.replace(file)

def environment(provider):
    home = Path('/root/mobile-codex') / provider
    home.mkdir(parents=True, exist_ok=True, mode=0o700)
    env = {**os.environ, 'HOME': str(home), 'PATH': str(home / '.copilot-cli/node_modules/.bin') + ':' + str(home / '.opencode/bin') + ':' + str(home / '.local/bin') + ':/usr/local/bin:/usr/bin:/bin',
           'TERM': 'xterm-256color', 'LANG': 'C.UTF-8', 'NO_COLOR': '1'}
    if provider == 'copilot':
        copilot_home = home / '.copilot'
        copilot_home.mkdir(parents=True, exist_ok=True, mode=0o700)
        env.update({'COPILOT_HOME': str(copilot_home), 'COPILOT_AUTO_UPDATE': 'false'})
        # Prevent unrelated shell credentials from silently overriding the account
        # the user explicitly connected inside this provider's isolated home.
        for key in list(env):
            if key in ('GH_TOKEN', 'GITHUB_TOKEN', 'COPILOT_GITHUB_TOKEN') or key.startswith('COPILOT_PROVIDER_'):
                env.pop(key, None)
    if provider == 'opencode':
        config_home = home / '.config'
        env.update({'XDG_CONFIG_HOME': str(config_home), 'XDG_DATA_HOME': str(home / '.local/share'),
                    'XDG_STATE_HOME': str(home / '.local/state'), 'XDG_CACHE_HOME': str(home / '.cache')})
        configure_opencode(env)
    # Ask the CLI for its documented manual browser flow; no authentication
    # credentials are fabricated or copied from a desktop account.
    env['BROWSER'] = '/workspace/open-browser'
    env['SSH_CONNECTION'] = '127.0.0.1 1 127.0.0.1 1'
    Path('/workspace/open-browser').write_text('#!/bin/sh\nprintf "\\n%s\\n" "$1"\n', encoding='utf-8')
    Path('/workspace/open-browser').chmod(0o700)
    return env

def configure_opencode(env):
    # Deny every native OpenCode tool. Only the app-owned mobile MCP namespace is exposed;
    # its server repeats the Android room lease, read/write mode, and approval checks.
    config = Path(env['XDG_CONFIG_HOME']) / 'opencode/opencode.json'
    write_json(config, {'update': 'disable', 'permissions': [
        {'action': '*', 'resource': '*', 'effect': 'deny'},
        {'action': 'mobile_*', 'resource': '*', 'effect': 'allow'},
    ]})
    return config


def capture(argv, env, timeout=20):
    try:
        p = subprocess.run(argv, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)
        return p.returncode, p.stdout[:LIMIT], p.stderr[:LIMIT]
    except subprocess.TimeoutExpired:
        return 124, '', '시간 초과'

def interrupted(code):
    """The command never finished: too slow under PRoot, or killed by a signal."""
    return code == 124 or code < 0

def claude_authenticated(code, text):
    """True or False only when the CLI said so; None when it could not answer."""
    if interrupted(code):
        return None
    try:
        logged_in = json.loads(text).get('loggedIn')
    except (ValueError, AttributeError):
        return None
    if logged_in is False:
        return False
    return True if logged_in is True and code == 0 else None

def probe(provider, binary, env):
    if not Path(binary).is_file():
        return {'state': 'missing', 'auth': 'signed_out', 'reason': 'CLI 설치를 눌러 앱 내부 Linux에 설치해 주세요.', 'models': []}
    deadline = time.monotonic() + PROBE_SECONDS
    steps = []
    def remaining(limit):
        return max(1, min(limit, deadline - time.monotonic()))
    def run(*argv, limit=STEP_SECONDS):
        started = time.monotonic()
        code, out, err = capture([binary, *argv], env, timeout=remaining(limit))
        # Step details stay inside the runner; they are excluded from capability state.
        steps.append({'step': ' '.join(argv), 'code': code, 'ms': int((time.monotonic() - started) * 1000), 'error': err[-300:] if code else ''})
        return code, out, err
    code, version, error = run('--version')
    if interrupted(code) or (code != 0 and NETWORK_FAILURE.search(error)):
        return {'state': 'unverified', 'auth': 'unknown', 'reason': SLOW_REASON, 'models': [], 'steps': steps}
    if code:
        return {'state': 'unavailable', 'auth': 'unknown', 'reason': 'CLI 실행 실패. Linux 라이브러리와 설치 상태를 확인해 주세요.', 'models': [], 'steps': steps}
    code, help_out, help_err = run('--help')
    help_text = help_out + '\n' + help_err  # agy prints its usage to stderr
    if interrupted(code) or (code != 0 and NETWORK_FAILURE.search(help_err)) or not help_text.strip():
        return {'state': 'unverified', 'auth': 'unknown', 'version': version.strip()[:150], 'reason': SLOW_REASON, 'models': [], 'steps': steps}
    required = ['--input-format', '--output-format', '--resume' if provider == 'claude' else '--conversation']
    if any(flag not in help_text for flag in required):
        return {'state': 'unsupported', 'auth': 'unknown', 'version': version.strip(), 'reason': '세션 스트리밍을 지원하는 CLI로 업데이트해 주세요.', 'models': [], 'steps': steps}
    models, usage = [], []
    if provider == 'claude':
        code, auth, _ = run('auth', 'status')
        authenticated = claude_authenticated(code, auth)
        # Aliases are read from the installed CLI, never a baked-in model list.
        section = re.search(r'--model\b(.*?)(?=\n\s+--|\Z)', help_text, re.S)
        aliases = re.findall(r'[\'\"]([a-z][a-z0-9._:/-]+)[\'\"]', section.group(1) if section else '')
        models = [{'id': m, 'label': m, 'efforts': []} for m in dict.fromkeys(aliases) if SAFE.fullmatch(m)]
        # Effort is intentionally disabled until this exact model advertises
        # supportedEffortLevels through the SDK initialize response.
        if authenticated:
            models = claude_models(binary, env, remaining(STEP_SECONDS))
            # /usage is a local command: it reports plan limits without sending a prompt.
            code, report, _ = run('-p', '/usage')
            usage = parse_claude_usage(report) if code == 0 else []
    else:
        code, listing, _ = run('models')
        if code == 0:
            for line in listing.splitlines():
                match = re.match(r'^\s*([a-z][a-z0-9._-]+)\s+(.+)$', line)
                if match and SAFE.fullmatch(match[1]):
                    # AGY encodes reasoning in model slugs. Preserve the exact
                    # slug rather than offering unsupported per-model effort.
                    models.append({'id': match[1], 'label': match[2].strip(), 'efforts': []})
        authenticated, usage = agy_status(*run('-p', '/usage'))
    state, auth, reason = {True: ('ready', 'signed_in', ''),
                           False: ('login_required', 'signed_out', '로그인을 눌러 CLI 계정 연결을 완료해 주세요.'),
                           None: ('unverified', 'unknown', SLOW_REASON)}[authenticated]
    return {'state': state, 'auth': auth,
            'version': version.strip()[:150], 'models': models, 'transport': 'app-linux',
            'usage': usage if authenticated else [],
            'reason': reason, 'steps': steps,
            'nativeAutoReview': supports_auto_review(provider, help_text),
            'nativeApproval': False, 'approval': 'mobile-mcp', 'resume': True, 'streaming': True}

def supports_auto_review(provider, help_text):
    section = re.search(r'--permission-mode\b(.*?)(?=\n\s+--|\Z)', help_text, re.S)
    return provider == 'claude' and bool(section and re.search(r'\bauto\b', section.group(1)))

def claude_models(binary, env, timeout=45):
    process = subprocess.Popen([binary, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json',
        '--verbose', '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
        '--setting-sources', '', '--settings', '{"disableAllHooks":true}'],
        env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    import queue
    import threading
    lines = queue.Queue()
    def read():
        for line in process.stdout:
            lines.put(line)
        lines.put(None)
    # A reader thread: select() cannot see lines already buffered by the text wrapper,
    # and the CLI may need several seconds to start in the Linux guest.
    threading.Thread(target=read, daemon=True).start()
    try:
        process.stdin.write(json.dumps({'type': 'control_request', 'request_id': 'models', 'request': {'subtype': 'initialize'}}) + '\n')
        process.stdin.flush()
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                line = lines.get(timeout=max(0.1, deadline - time.monotonic()))
            except queue.Empty:
                break
            if line is None:
                break
            try:
                value = json.loads(line)
            except ValueError:
                continue
            if value.get('type') != 'control_response':
                continue
            items = value.get('response', {}).get('response', {}).get('models', [])
            return [{'id': m['value'], 'label': m.get('displayName', m['value']),
                     'efforts': m.get('supportedEffortLevels') or [] if m.get('supportsEffort') else [],
                     'effortSupported': m.get('supportsEffort')}
                    for m in items if SAFE.fullmatch(m.get('value', ''))]
    except (OSError, KeyError):
        return []
    finally:
        # End of input lets the CLI exit by itself, so it can finish saving a refreshed token.
        try:
            process.stdin.close()
            process.wait(timeout=2)
        except (OSError, subprocess.TimeoutExpired):
            process.terminate()
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        for stream in (process.stdin, process.stdout):
            try:
                stream.close()
            except OSError:
                pass
    return []

def arguments(provider, binary, config):
    if provider == 'opencode':
        raise ValueError('OpenCode must use the ACP transport, not the generic CLI run path.')
    approval = config.get('approvalMode', 'ask')
    if approval not in ('ask', 'allow-all', 'auto-review') or (approval == 'auto-review' and provider != 'claude'):
        raise ValueError('이 공급자가 지원하지 않는 승인 방식입니다.')
    for key in ('model', 'effort', 'sessionId'):
        if config.get(key) and not SAFE.fullmatch(config[key]):
            raise ValueError('잘못된 CLI 옵션입니다: ' + key)
    if provider == 'claude':
        args = [binary, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
                '--include-partial-messages', '--tools', '', '--strict-mcp-config', '--mcp-config', '/workspace/mcp.json',
                '--setting-sources', '', '--settings', '{"disableAllHooks":true}', '--permission-mode',
                'auto' if approval == 'auto-review' else 'dontAsk']
        # Pre-allowing the MCP wildcard skips Claude's classifier. Only manual/all
        # modes delegate approval entirely to Android; auto must pass the native gate.
        if config.get('mode') != 'chat' and approval != 'auto-review':
            args += ['--allowedTools', 'mcp__mobile__*']
        if config.get('sessionId'):
            args += ['--resume', config['sessionId']]
    else:
        args = [binary, '--input-format', 'stream-json', '--output-format', 'stream-json',
                '--agent', 'mobile-room', '--disable-slash-commands']
        if config.get('sessionId'):
            args += ['--conversation', config['sessionId']]
    if config.get('model'):
        args += ['--model', config['model']]
    if config.get('effort'):
        args += ['--effort', config['effort']]
    return args

def configure(provider, config, env):
    server = {'command': '/usr/bin/python3', 'args': ['/workspace/mobile-mcp.py', '/workspace/run.json']}
    mcp = {'mcpServers': {} if config.get('mode') == 'chat' else {'mobile': server}}
    write_json(Path('/workspace/mcp.json'), mcp)
    if provider == 'agy':
        mcp['mcpServers']['attachments'] = {**server, 'args': [*server['args'], 'attachments']}
        # This HOME belongs only to this integration; never rewrite a user's
        # pre-existing Termux/desktop settings or credentials.
        home = Path(env['HOME'])
        settings_path = home / '.gemini/antigravity-cli/settings.json'
        settings = json.loads(settings_path.read_text(encoding='utf-8')) if settings_path.exists() else {}
        settings.update({
            'toolPermission': 'request-review', 'artifactReviewPolicy': 'asks-for-review',
            'permissions': {'deny': ['command(*)', 'read_file(*)', 'write_file(*)', 'read_url(*)'],
                            'allow': ['mcp(attachments/read_attached_images)'] +
                                     ([] if config.get('mode') == 'chat' else ['mcp(mobile/*)'])}})
        write_json(settings_path, settings)
        write_json(Path('/workspace/.agents/mcp_config.json'), mcp)
        agent = Path('/workspace/.agents/agents/mobile-room.md')
        agent.parent.mkdir(parents=True, exist_ok=True)
        agent.write_text('---\nname: mobile-room\ndescription: Mobile Codex room participant\nmainAgent: true\nsubagent: false\n'
                         'commandExecutionPolicy: off\ntools: []\n---\n'
                         'Use only the provided mobile MCP tools for project and phone operations.\n', encoding='utf-8')

CLAUDE_USAGE_LINE = re.compile(r'^\s*(\S.*?):\s*(\d{1,3}(?:\.\d+)?)%\s*used(?:\s*[·•|-]\s*resets\s+(.+?))?\s*$', re.I)
CLAUDE_RESET = re.compile(r'^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(UTC\)$', re.I)
MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

def claude_reset_time(text, now=None):
    """'Oct 17, 7pm (UTC)' as an ISO time. /usage omits the year: use the next such date."""
    from datetime import datetime, timedelta, timezone
    match = CLAUDE_RESET.match(text.strip())
    if not match or match[1].lower()[:3] not in MONTHS:
        return ''
    now = now or datetime.now(timezone.utc)
    hour = int(match[3]) % 12 + (12 if match[5].lower() == 'pm' else 0)
    try:
        moment = datetime(now.year, MONTHS.index(match[1].lower()[:3]) + 1, int(match[2]), hour, int(match[4] or 0), tzinfo=timezone.utc)
        if moment < now - timedelta(days=1):
            moment = moment.replace(year=now.year + 1)
    except ValueError:
        return ''
    return moment.strftime('%Y-%m-%dT%H:%M:%SZ')

def parse_claude_usage(text, now=None):
    """Rows of `claude -p /usage`, e.g. 'Current week (all models): 40% used · resets Oct 17, 7pm (UTC)'."""
    rows = []
    for line in text.splitlines():
        match = CLAUDE_USAGE_LINE.match(line)
        if not match or len(rows) >= 8:
            continue
        label, reset = match[1].strip()[:80], (match[3] or '').strip()[:60]
        limit = 'week' if 'week' in label.lower() else 'session' if 'session' in label.lower() else ''
        rows.append({'label': label, 'limit': limit, 'remainingPercent': max(0.0, 100.0 - min(100.0, float(match[2]))),
                     'resetsAt': claude_reset_time(reset, now), 'resetText': reset})
    return rows

USAGE_LINE = re.compile(r'^\s*(\S.*?)(?:\t+|\s{2,})(\S.*?)(?:\t+|\s{2,})(\d{1,3}(?:\.\d+)?)%(?:(?:\t+|\s{2,})(\S+))?\s*$')

def parse_agy_usage(text):
    """Rows of `agy -p /usage`: model group, limit name, percent remaining, reset time."""
    rows = []
    for line in text.splitlines():
        match = USAGE_LINE.match(line)
        if match and len(rows) < 8:
            rows.append({'label': match[1].strip()[:80], 'limit': match[2].strip()[:80],
                         'remainingPercent': min(100.0, float(match[3])), 'resetsAt': (match[4] or '')[:40]})
    return rows

def agy_status(code, usage, error):
    """Whether agy is signed in, and its usage limits, from one /usage call.

    None means agy could not answer: a timeout or network failure is not a sign-out."""
    text = usage + '\n' + error
    if interrupted(code) or NETWORK_FAILURE.search(text):
        return None, []
    if SIGNED_OUT.search(text):
        return False, []
    if code or not usage.strip():
        return None, []
    return True, parse_agy_usage(usage)

def terminal(argv, env, onboarding=False):
    from terminal_io import run_terminal
    # AGY draws first-run menus by moving the cursor. Send snapshots there;
    # leave installer and Claude line-oriented output unchanged.
    return run_terminal(argv, env, lambda text: emit(kind='output', text=text),
                        columns=100 if onboarding else 500,
                        input_result=lambda result: emit(kind='inputResult', **result),
                        screen_output=(lambda text: emit(kind='screen', text=text)) if onboarding else None,
                        login_link=(lambda url: emit(kind='loginLink', url=url)) if onboarding else None)

def download_installer(url, installer, env):
    # Match the official curl-based installer. Python urllib is rejected with
    # HTTP 403 by claude.ai even when curl follows the same HTTPS URL successfully.
    result = subprocess.run(['/usr/bin/curl', '--fail', '--show-error', '--silent', '--location',
        '--proto', '=https', '--proto-redir', '=https', '--max-time', '60', '--max-filesize', str(LIMIT),
        '--output', str(installer), url], env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=65)
    if result.returncode:
        installer.unlink(missing_ok=True)
        raise RuntimeError('공식 CLI 설치 파일 다운로드 실패: ' + result.stderr.strip()[:600])
    script = installer.read_bytes()
    if not script or len(script) > LIMIT or not script.startswith(b'#!/'):
        installer.unlink(missing_ok=True)
        raise ValueError('설치 파일 내용 또는 크기가 올바르지 않습니다.')

def copilot_acp_arguments(binary):
    if not isinstance(binary, str) or not binary.startswith('/') or '\0' in binary:
        raise ValueError('Copilot executable must be an absolute path')
    # GitHub's ACP server supports --available-tools as its documented
    # allowlist. Keep only the Android-hosted MCP tools; never enable native
    # shell/file/browser tools that could bypass the Android permission gate.
    mobile_tools = ','.join((
        'mobile-mobile_list', 'mobile-mobile_search', 'mobile-mobile_read', 'mobile-mobile_write', 'mobile-mobile_create',
        'mobile-mobile_mkdir', 'mobile-mobile_rename', 'mobile-mobile_move', 'mobile-mobile_delete',
        'mobile-mobile_phone_status', 'mobile-mobile_phone_apps', 'mobile-mobile_phone_screen', 'mobile-mobile_phone_action',
    ))
    return [binary, '--acp', '--stdio', '--available-tools=' + mobile_tools]

def copilot_probe(binary, env):
    if not binary or not Path(binary).is_file():
        return {'state': 'missing', 'auth': 'signed_out',
                'reason': 'GitHub Copilot CLI belum terpasang. Jalankan instalasi CLI terlebih dahulu.', 'models': []}
    code, version, error = capture([binary, '--version'], env, timeout=30)
    if code or interrupted(code) or NETWORK_FAILURE.search(error):
        return {'state': 'unverified', 'auth': 'unknown', 'reason': SLOW_REASON, 'models': []}
    # Do not inspect or parse OAuth token material. This marker is written only
    # after the official device-code login command exits successfully.
    marker = Path(env['COPILOT_HOME']) / '.mobile-codex-login-ok'
    if not marker.is_file():
        return {'state': 'login_required', 'auth': 'signed_out', 'version': version.strip()[:150],
                'reason': 'Hubungkan akun GitHub melalui login resmi Copilot CLI.', 'models': [{'id': 'account-default', 'label': 'Copilot account default', 'efforts': []}]}
    return {'state': 'ready', 'auth': 'signed_in', 'version': version.strip()[:150],
            'models': [{'id': 'account-default', 'label': 'Copilot account default', 'efforts': []}], 'transport': 'app-linux', 'resume': True, 'streaming': True,
            'usage': [], 'usageAvailable': False,
            'reason': 'Status login terakhir berhasil; validasi ulang dilakukan saat ACP membuka sesi.'}


def opencode_probe(binary, env):
    if not binary or not Path(binary).is_file():
        return {'state': 'missing', 'auth': 'signed_out', 'reason': 'OpenCode CLI belum terpasang. Jalankan instalasi CLI terlebih dahulu.', 'models': []}
    code, version, error = capture([binary, '--version'], env, timeout=30)
    if code or interrupted(code):
        return {'state': 'unverified', 'auth': 'unknown', 'reason': SLOW_REASON, 'models': []}
    auth_code, auth_text, auth_error = capture([binary, 'auth', 'list', '--format', 'json'], env, timeout=30)
    model_code, model_text, model_error = capture([binary, 'models'], env, timeout=45)
    if interrupted(auth_code) or interrupted(model_code) or NETWORK_FAILURE.search(auth_error + model_error):
        return {'state': 'unverified', 'auth': 'unknown', 'version': version.strip()[:150], 'reason': SLOW_REASON, 'models': []}
    if auth_code != 0 or model_code != 0:
        return {'state': 'unverified', 'auth': 'unknown', 'version': version.strip()[:150],
                'reason': 'Status akun atau daftar model OpenCode tidak dapat diperiksa.', 'models': []}
    try:
        auth_data = json.loads(auth_text)
        if isinstance(auth_data, list):
            auth_rows = auth_data
        elif isinstance(auth_data, dict):
            auth_key = next((key for key in ('auth', 'providers', 'accounts') if key in auth_data), None)
            if auth_key is not None:
                auth_rows = auth_data[auth_key]
            elif 'provider' in auth_data:
                auth_rows = [auth_data]
            elif not auth_data:
                auth_rows = []
            else:
                raise ValueError('Unrecognized OpenCode auth-list object')
        else:
            raise ValueError('Unrecognized OpenCode auth-list format')
        if not isinstance(auth_rows, (list, dict)):
            raise ValueError('Unrecognized OpenCode auth-list entries')
        authenticated = len(auth_rows) > 0
    except (ValueError, TypeError):
        return {'state': 'unverified', 'auth': 'unknown', 'version': version.strip()[:150],
                'reason': 'Format status akun OpenCode tidak dikenali; tidak menganggap akun sudah login.', 'models': []}
    models = []
    for line in model_text.splitlines():
        candidate = line.strip().split()[0] if line.strip() else ''
        if '/' in candidate and SAFE.fullmatch(candidate):
            models.append({'id': candidate, 'label': candidate, 'efforts': []})
        if len(models) >= 200:
            break
    if not authenticated:
        return {'state': 'login_required', 'auth': 'signed_out', 'version': version.strip()[:150],
                'reason': 'Hubungkan provider atau akun melalui login OpenCode.', 'models': models}
    if not models:
        return {'state': 'unverified', 'auth': 'unknown', 'version': version.strip()[:150],
                'reason': 'OpenCode belum menampilkan model yang dapat dipilih.', 'models': []}
    return {'state': 'ready', 'auth': 'signed_in', 'version': version.strip()[:150],
            'models': models, 'transport': 'app-linux', 'reason': ''}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('provider', choices=['claude', 'agy', 'opencode', 'copilot'])
    parser.add_argument('action', choices=['probe', 'install', 'login', 'run', 'acp'])
    args = parser.parse_args()
    env = environment(args.provider)
    if args.provider == 'opencode':
        binary = shutil.which('opencode', path=env['PATH'])
    elif args.provider == 'copilot':
        binary = shutil.which('copilot', path=env['PATH'])
    else:
        binary = str(Path(env['HOME']) / '.local/bin' / ('claude' if args.provider == 'claude' else 'agy'))
    if args.action == 'probe':
        emit(kind='probe', **(opencode_probe(binary, env) if args.provider == 'opencode' else copilot_probe(binary, env) if args.provider == 'copilot' else probe(args.provider, binary, env)))
    elif args.action == 'install':
        if args.provider == 'copilot':
            npm = shutil.which('npm', path=env['PATH'])
            if not npm:
                emit(kind='runtime-error', message='npm tidak tersedia di Linux runtime. Perbarui paket Node.js dan npm.')
                sys.exit(1)
            prefix = str(Path(env['HOME']) / '.copilot-cli')
            sys.exit(terminal([npm, 'install', '--prefix', prefix, '--no-audit', '--no-fund', '@github/copilot'], env))
        url = ('https://opencode.ai/v2/install' if args.provider == 'opencode' else
               'https://claude.ai/install.sh' if args.provider == 'claude' else 'https://antigravity.google/cli/install.sh')
        installer = Path('/workspace/official-install.sh')
        download_installer(url, installer, env)
        # The agy shell bootstrapper accepts --dir/--help only; its native
        # installer handles interactive shell setup through the same terminal.
        options = ['stable'] if args.provider == 'claude' else []
        sys.exit(terminal(['/bin/bash', str(installer), *options], env))
    elif args.action == 'login':
        if not binary or not Path(binary).is_file():
            emit(kind='runtime-error', message='CLI 설치를 눌러 앱 내부 Linux에 설치해 주세요.')
            sys.exit(1)
        # Copilot's documented device-code OAuth flow is explicit and visible.
        # The app records only a success marker; it never reads the OAuth token.
        if args.provider == 'copilot':
            marker = Path(env['COPILOT_HOME']) / '.mobile-codex-login-ok'
            marker.unlink(missing_ok=True)
            code = terminal([binary, 'login', '--device-code'], env, onboarding=True)
            if code == 0:
                marker.write_text('ok\\n', encoding='utf-8')
                marker.chmod(0o600)
            sys.exit(code)
        # OpenCode uses its documented terminal auth picker. No credential files are read or copied.
        if args.provider == 'opencode':
            sys.exit(terminal([binary, 'auth', 'login'], env, onboarding=True))
        # agy has no login command: after signing in it stays open as an agent, so the
        # user ends it with the app's finish button. Never run a second agy alongside it.
        sys.exit(terminal([binary, 'auth', 'login'] if args.provider == 'claude' else [binary], env, onboarding=args.provider == 'agy'))
    elif args.action == 'acp':
        if args.provider not in ('opencode', 'copilot') or not binary or not Path(binary).is_file():
            print('Agent CLI belum terpasang. Jalankan instalasi CLI terlebih dahulu.', file=sys.stderr)
            sys.exit(1)
        if args.provider == 'copilot':
            # ACP stdout is protocol-only. Native tools are denied; the app-owned
            # mobile MCP server is the only workspace bridge exposed to the agent.
            os.execve(binary, copilot_acp_arguments(binary), env)
        # OpenCode private logs are routed to stderr by --print-logs.
        os.execve(binary, [binary, '--print-logs', 'acp'], env)
    else:
        if not Path(binary).is_file():
            emit(kind='runtime-error', message='CLI 설치를 눌러 앱 내부 Linux에 설치해 주세요.')
            sys.exit(1)
        config = json.loads(Path('/workspace/run.json').read_text(encoding='utf-8'))
        configure(args.provider, config, env)
        os.execve(binary, arguments(args.provider, binary, config), env)

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        if len(sys.argv) > 2 and sys.argv[2] == 'acp':
            print(str(error)[:1000], file=sys.stderr)
        else:
            emit(kind='runtime-error', message=str(error)[:1000])
        sys.exit(1)
