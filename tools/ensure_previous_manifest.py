#!/usr/bin/env python3
"""Create a safe versionCode=0 baseline only when the fork has no GitHub releases."""
import argparse
import json
import os
from pathlib import Path
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    repo = os.environ.get('GITHUB_REPOSITORY', '')
    if not repo or '/' not in repo:
        raise SystemExit('GITHUB_REPOSITORY must identify the fork repository.')
    result = subprocess.run(['gh', 'release', 'list', '--repo', repo, '--limit', '100', '--json', 'tagName'], check=True, capture_output=True, text=True)
    releases = json.loads(result.stdout)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if releases:
        subprocess.run(['gh', 'release', 'download', '--repo', repo, '--pattern', 'mobile-codex-update.json', '--dir', str(args.output.parent)], check=True)
        downloaded = args.output.parent / 'mobile-codex-update.json'
        if not downloaded.is_file():
            raise SystemExit('Existing releases were found but no update manifest was downloaded; refusing to reset version history.')
        data = json.loads(downloaded.read_text())
        if data.get('applicationId') != 'dev.mobilecodex.fork' or type(data.get('versionCode')) is not int:
            raise SystemExit('Previous release manifest has an unexpected fork identity.')
        if downloaded.resolve() != args.output.resolve():
            downloaded.replace(args.output)
    else:
        args.output.write_text(json.dumps({'applicationId': 'dev.mobilecodex.fork', 'versionCode': 0, 'versionName': '0.0.0'}, indent=2) + '\n')
        print('No previous releases found; created initial versionCode=0 baseline.')


if __name__ == '__main__':
    main()
