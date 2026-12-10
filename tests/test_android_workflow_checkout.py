import pathlib
import unittest


class AndroidWorkflowCheckoutTests(unittest.TestCase):
    def test_pull_request_checkout_uses_live_base_ref(self):
        workflow = pathlib.Path(".github/workflows/android.yml").read_text(encoding="utf-8")
        self.assertIn(
            'refs/heads/$GITHUB_BASE_REF:refs/remotes/origin/pr-base',
            workflow,
        )
        self.assertIn(
            'PR_BASE_SHA="$(git rev-parse refs/remotes/origin/pr-base)"',
            workflow,
        )
        self.assertIn('grep -Fx "$PR_BASE_SHA"', workflow)
        self.assertIn('grep -F "$PR_HEAD_SHA"', workflow)
        self.assertNotIn(
            'PR_BASE_SHA: ${{ github.event.pull_request.base.sha }}',
            workflow,
        )


if __name__ == "__main__":
    unittest.main()
