"""Exercise the public PortCI CLI without executing any generated jobs."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import yaml

CLI = Path(__file__).resolve().with_name("portci.py")
CHECKS = """\
api: goported/v1
name: Registry release
triggers: [manual, validated]
go: '1.25.2'
stages:
  - id: validate
    timeout: 25
    steps: [git.checkout, go.verify, go.build, go.test]
"""
EXTRA = """\
  - id: extra-checks
    timeout: 60
    steps: [git.checkout, go.vet, go.race]
"""
RELEASE = """\
  - id: stage
    steps: [git.checkout, go.stage]
  - id: publish
    steps: [approval.owner, r2.publish, registry.verify]
"""


class PortCITest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / "ci.yml"
        self.output = Path(tmp.name) / "workflow.yml"

    def cli(self, command, *, valid=True):
        args = [sys.executable, str(CLI), command, "--file", str(self.source)]
        if command in ("build", "diff"):
            args.extend(["--output", str(self.output)])
        result = subprocess.run(args, capture_output=True, text=True, timeout=15)
        message = result.stdout + result.stderr
        if valid:
            self.assertEqual(result.returncode, 0, message)
        else:
            self.assertNotEqual(result.returncode, 0, message)
            self.assertTrue(message.strip())
            self.assertNotIn("Traceback", message)
        return result.stdout

    def compile(self, source):
        self.source.write_text(source)
        self.cli("build")
        # Preserve the literal Actions key "on" under YAML 1.1.
        return yaml.load(self.output.read_text(), Loader=yaml.BaseLoader)

    def test_release_chain_and_credential_boundary(self):
        workflow = self.compile(CHECKS + EXTRA + RELEASE)
        jobs = workflow["jobs"]
        for job in ("validate", "extra-checks"):
            self.assertEqual(jobs[job]["needs"], "verifier")
        self.assertEqual(jobs["stage"]["needs"], ["validate", "extra-checks"])
        self.assertEqual(jobs["publish"]["needs"], "stage")
        self.assertEqual(jobs["extra-checks"]["timeout-minutes"], "60")
        self.assertIn("go vet", str(jobs["extra-checks"]))
        self.assertIn("-race", str(jobs["extra-checks"]))
        self.assertIn("refs/heads/main", jobs["validate"]["if"])
        self.assertEqual(jobs["publish"]["environment"], "registry-release")
        self.assertIn("workflow_dispatch", workflow["on"])
        self.assertIn("repository_dispatch", workflow["on"])
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        writer = jobs.pop("publish")
        self.assertNotIn("secrets.", str(workflow))
        write_steps = [s for s in writer["steps"] if "secrets." in str(s)]
        self.assertEqual(len(write_steps), 1)
        self.assertIn("publish.py", write_steps[0]["run"])
        self.assertIn("verify_live.py", str(writer))

    def test_checks_only_and_manual_trigger(self):
        workflow = self.compile(CHECKS.replace("[manual, validated]", "[manual]"))
        self.assertEqual(set(workflow["jobs"]), {"verifier", "validate"})
        self.assertIn("workflow_dispatch", workflow["on"])
        self.assertNotIn("repository_dispatch", workflow["on"])
        self.assertNotIn("secrets.", str(workflow))
        self.assertNotIn("registry-release", str(workflow["jobs"]["validate"]))

    def test_dispatch_only_and_pinned_actions(self):
        workflow = self.compile(CHECKS.replace("[manual, validated]", "[validated]") + RELEASE)
        self.assertNotIn("workflow_dispatch", workflow["on"])
        self.assertEqual(workflow["on"]["repository_dispatch"]["types"], ["goported-release-validated"])
        for name, job in workflow["jobs"].items():
            if name != "verifier":
                self.assertIn("refs/heads/main", job["if"])
                self.assertNotIn("workflow_dispatch", job["if"])
            for step in job["steps"]:
                if "uses" in step:
                    self.assertRegex(step["uses"], r"^actions/[a-z-]+@[0-9a-f]{40}$")
                if step.get("uses", "").startswith("actions/checkout@"):
                    self.assertEqual(step["with"]["persist-credentials"], "false")
        self.assertIn("portci.py diff", str(workflow["jobs"]["verifier"]))

    def test_parallel_checks_cannot_replace_required_validation(self):
        partial = CHECKS.replace(", go.test", "")
        separate = EXTRA.replace("go.vet, go.race", "go.test")
        self.source.write_text(partial + separate + RELEASE)
        self.cli("check", valid=False)

    def test_plan_and_drift_detection(self):
        self.source.write_text(CHECKS + RELEASE)
        self.cli("check")
        self.assertIn("publish", self.cli("plan"))
        self.assertFalse(self.output.exists())
        self.cli("build")
        expected = self.output.read_bytes()
        self.cli("diff")
        modified = expected + b"# manual edit\n"
        self.output.write_bytes(modified)
        self.cli("diff", valid=False)
        self.assertEqual(self.output.read_bytes(), modified)
        self.cli("build")
        self.assertEqual(self.output.read_bytes(), expected)

    def test_invalid_build_preserves_previous_workflow(self):
        self.output.write_text("keep\n")
        self.source.write_text(CHECKS + RELEASE.replace("approval.owner, ", ""))
        self.cli("build", valid=False)
        self.assertEqual(self.output.read_text(), "keep\n")

    def test_invalid_documents_are_rejected(self):
        for label, source in {
            "unsupported API": CHECKS.replace("v1", "v2"),
            "wrong order": CHECKS.replace("go.build, go.test", "go.test, go.build") + RELEASE,
            "unknown trigger": CHECKS.replace("validated", "push"),
            "duplicate trigger": CHECKS.replace("validated", "manual"),
            "invalid toolchain": CHECKS.replace("1.25.2", "latest"),
            "tag": CHECKS.replace("timeout: 25", "timeout: !!int 25"),
            "empty pipeline": CHECKS.split("stages:")[0] + "stages: []",
            "duplicate operation": CHECKS.replace("go.test", "go.test, go.test"),
            "unsafe stage ID": CHECKS.replace("id: validate", "id: test;echo"),
            "unapproved staging": CHECKS + RELEASE.split("  - id: publish")[0],
            "duplicate stage field": CHECKS.replace("timeout: 25", "timeout: 25\n    timeout: 30"),
            "unknown field": CHECKS + "run: echo hello\n",
            "duplicate key": CHECKS + "api: goported/v1\n",
            "duplicate stage": CHECKS + EXTRA.replace("extra-checks", "validate") + RELEASE,
            "reserved job": CHECKS + EXTRA.replace("extra-checks", "verifier") + RELEASE,
            "anchor": CHECKS.replace("steps: [", "steps: &checks ["),
            "alias": CHECKS.replace("steps: [", "steps: &checks [") +
                     "  - id: copy\n    steps: *checks\n",
            "multiple documents": CHECKS + "---\n" + CHECKS,
            "non-string step": CHECKS.replace("go.test", "{run: go test}"),
            "boolean timeout": CHECKS.replace("timeout: 25", "timeout: true"),
            "timeout too low": CHECKS.replace("timeout: 25", "timeout: 0"),
            "timeout too high": CHECKS.replace("timeout: 25", "timeout: 61"),
            "expression": CHECKS.replace("Registry release", "${{ github.actor }}"),
            "shell": CHECKS.replace("go.test", "'go test ./...'"),
            "no checkout": CHECKS.replace("git.checkout, ", "") + RELEASE,
            "no test": CHECKS.replace(", go.test", "") + RELEASE,
            "no approval": CHECKS + RELEASE.replace("approval.owner, ", ""),
            "late approval": CHECKS + RELEASE.replace("approval.owner, r2.publish",
                                                      "r2.publish, approval.owner"),
            "no verification": CHECKS + RELEASE.replace(", registry.verify", ""),
            "post-publish check": CHECKS + RELEASE + EXTRA,
        }.items():
            with self.subTest(label=label):
                self.source.write_text(source)
                self.cli("check", valid=False)


if __name__ == "__main__":
    unittest.main()
