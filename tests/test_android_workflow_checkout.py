import pathlib
import unittest


class AndroidWorkflowCheckoutTests(unittest.TestCase):
    def test_both_pull_request_checkouts_use_live_base_ref(self):
        workflow = pathlib.Path(".github/workflows/android.yml").read_text(encoding="utf-8")
        fetch = 'refs/heads/$GITHUB_BASE_REF:refs/remotes/origin/pr-base'
        base_sha = 'PR_BASE_SHA="$(git rev-parse refs/remotes/origin/pr-base)"'
        self.assertEqual(workflow.count(fetch), 2)
        self.assertEqual(workflow.count(base_sha), 2)
        self.assertEqual(workflow.count('grep -Fx "$PR_BASE_SHA"'), 2)
        self.assertEqual(workflow.count('grep -F "$PR_HEAD_SHA"'), 2)
        self.assertNotIn('PR_BASE_SHA: ${{ github.event.pull_request.base.sha }}', workflow)


if __name__ == "__main__":
    unittest.main()
