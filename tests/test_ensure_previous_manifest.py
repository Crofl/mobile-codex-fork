import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('ensure_previous_manifest', Path(__file__).parents[1] / 'tools/ensure_previous_manifest.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class EnsurePreviousManifestTests(unittest.TestCase):
    def test_creates_zero_baseline_only_when_release_list_is_empty(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'previous' / 'mobile-codex-update.json'
            completed = subprocess.CompletedProcess(['gh'], 0, stdout='[]', stderr='')
            with patch.dict(os.environ, {'GITHUB_REPOSITORY': 'owner/mobile-codex-fork'}), patch.object(module.subprocess, 'run', return_value=completed):
                with patch('sys.argv', ['ensure_previous_manifest.py', '--output', str(output)]):
                    module.main()
            value = json.loads(output.read_text())
            self.assertEqual(value['applicationId'], 'dev.mobilecodex.fork')
            self.assertEqual(value['versionCode'], 0)

    def test_does_not_reset_history_when_existing_release_has_no_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'previous' / 'mobile-codex-update.json'
            completed = subprocess.CompletedProcess(['gh'], 0, stdout='[{"tagName":"v0.1.0"}]', stderr='')
            with patch.dict(os.environ, {'GITHUB_REPOSITORY': 'owner/mobile-codex-fork'}), patch.object(module.subprocess, 'run', return_value=completed) as run:
                with patch('sys.argv', ['ensure_previous_manifest.py', '--output', str(output)]):
                    with self.assertRaises(SystemExit):
                        module.main()
            self.assertFalse(output.exists())
            self.assertEqual(run.call_count, 2)


if __name__ == '__main__':
    unittest.main()
