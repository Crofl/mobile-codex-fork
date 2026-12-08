#!/usr/bin/env python3
"""Sign fork APKs with the dedicated owner-managed key, never a generated fallback."""
import argparse
import base64
import binascii
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

EXPECTED_CERTIFICATES = json.loads((Path(__file__).with_name('release-policy.json')).read_text())['signingCertificateSha256']
EXPECTED_CERT_SHA256 = EXPECTED_CERTIFICATES[0] if EXPECTED_CERTIFICATES else None
SECRET_NAME = 'MOBILE_CODEX_FORK_SIGNING_JSON'


class SigningError(RuntimeError):
    pass


def read_credentials(raw):
    if not raw:
        raise SigningError('Configure the MOBILE_CODEX_FORK_SIGNING_JSON repository secret before building an update APK.')
    try:
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise ValueError()
        for field in ('keystoreBase64', 'keyAlias', 'storePassword', 'keyPassword'):
            if not isinstance(data.get(field), str) or not data[field] or '\0' in data[field]:
                raise ValueError()
        key = base64.b64decode(data['keystoreBase64'], validate=True)
        if not key or len(key) > 65536:
            raise ValueError()
    except (ValueError, TypeError, binascii.Error):
        raise SigningError('Invalid signing secret: expected keystoreBase64, keyAlias, storePassword and keyPassword.') from None
    return data, key


def checked_run(args, env):
    # Capture diagnostics: a tool error must never echo supplied credentials.
    try:
        return subprocess.run(args, env=env, check=True, capture_output=True, text=True).stdout
    except (OSError, subprocess.CalledProcessError):
        raise SigningError('APK signing/verification failed. Check the dedicated fork key and its credentials.') from None


def verify_certificate(output):
    if not EXPECTED_CERTIFICATES:
        raise SigningError('Fork signing certificate is not pinned in tools/release-policy.json.')
    certificates = re.findall(r'Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})', output)
    if [c.lower() for c in certificates] != EXPECTED_CERTIFICATES:
        raise SigningError('APK signer does not match the pinned fork certificate; refusing to publish.')


def sign_apk(apk, build_tools, raw, bootstrap_pin=False):
    data, key_bytes = read_credentials(raw)
    apk = Path(apk).resolve()
    if not apk.is_file():
        raise SigningError('Built APK is missing.')
    env = dict(os.environ)
    env.pop(SECRET_NAME, None)
    env['MC_STORE_PASSWORD'] = data['storePassword']
    env['MC_KEY_PASSWORD'] = data['keyPassword']
    signer = str(Path(build_tools) / ('apksigner.bat' if os.name == 'nt' else 'apksigner'))
    # Keep the key outside the checkout, artifacts and dependency cache. Remove
    # it on success and failure. The APK changes only after verification.
    with tempfile.TemporaryDirectory(prefix='mobile-codex-signing-', dir=os.environ.get('RUNNER_TEMP')) as directory:
        key = Path(directory) / 'fork-release.keystore'
        with key.open('xb') as stream:
            key.chmod(0o600)
            stream.write(key_bytes)
        fd, name = tempfile.mkstemp(prefix='.signed-', suffix='.apk', dir=apk.parent)
        os.close(fd)
        pending = Path(name)
        try:
            checked_run([signer, 'sign', '--ks', str(key), '--ks-key-alias', data['keyAlias'],
                         '--ks-pass', 'env:MC_STORE_PASSWORD', '--key-pass', 'env:MC_KEY_PASSWORD',
                         '--v4-signing-enabled', 'false', '--out', str(pending), str(apk)], env)
            result = checked_run([signer, 'verify', '--print-certs', str(pending)], env)
            certificates = re.findall(r'Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})', result)
            if not EXPECTED_CERTIFICATES and bootstrap_pin:
                if len(certificates) != 1:
                    raise SigningError('Expected exactly one dedicated fork signer certificate.')
                policy_path = Path(__file__).with_name('release-policy.json')
                policy = json.loads(policy_path.read_text())
                if policy.get('signingCertificateSha256'):
                    raise SigningError('A signing certificate is already pinned; bootstrap mode is no longer allowed.')
                policy['signingCertificateSha256'] = [certificates[0].lower()]
                temporary = policy_path.with_suffix('.json.tmp')
                temporary.write_text(json.dumps(policy, indent=2) + '\n')
                temporary.replace(policy_path)
                EXPECTED_CERTIFICATES[:] = policy['signingCertificateSha256']
            verify_certificate(result)
            checked_run([str(Path(build_tools) / ('zipalign.exe' if os.name == 'nt' else 'zipalign')), '-c', '-P', '16', '4', str(pending)], env)
            pending.replace(apk)
        finally:
            pending.unlink(missing_ok=True)
    print('APK signature verified against the pinned fork release certificate: ' + EXPECTED_CERTIFICATES[0])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-config', action='store_true')
    parser.add_argument('--bootstrap-pin', action='store_true', help='First-time local bootstrap only: pin the dedicated fork certificate after signing.')
    parser.add_argument('--apk', type=Path)
    parser.add_argument('--build-tools', type=Path)
    args = parser.parse_args()
    try:
        raw = os.environ.get(SECRET_NAME, '')
        if args.check_config:
            read_credentials(raw)
            print('Signing secret is configured.')
        else:
            if not args.build_tools or not args.apk:
                parser.error('--apk and --build-tools are required when signing')
            sign_apk(args.apk, args.build_tools, raw, bootstrap_pin=args.bootstrap_pin)
    except SigningError as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
