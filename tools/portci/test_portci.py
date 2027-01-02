"""Exercise the public PortCI CLI without running package code."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import json

CLI = Path(__file__).resolve().with_name("portci.py")
CHECKS = """\
api: goported/v1
name: Registry release
triggers: [tag]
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

    def cli(self, command, *options, valid=True):
        args = [sys.executable, str(CLI), command, "--file", str(self.source)]
        args.extend(options)
        result = subprocess.run(args, capture_output=True, text=True, timeout=15)
        message = result.stdout + result.stderr
        if valid:
            self.assertEqual(result.returncode, 0, message)
        else:
            self.assertNotEqual(result.returncode, 0, message)
            self.assertTrue(message.strip())
            self.assertNotIn("Traceback", message)
        return result.stdout

    def test_release_plan_is_read_only(self):
        content = CHECKS + EXTRA + RELEASE
        self.source.write_text(content)
        self.assertIn("(release)", self.cli("check", "--release"))
        plan = self.cli("plan", "--release")
        self.assertIn("Go 1.25.2  |  tag  |  release", plan)
        self.assertIn("validate  |  needs verifier  |  25m", plan)
        self.assertIn("extra-checks  |  needs verifier  |  60m", plan)
        self.assertIn("stage  |  needs validate, extra-checks  |  25m", plan)
        self.assertIn("publish  |  needs stage  |  15m", plan)
        self.assertIn("approval.owner -> r2.publish -> registry.verify", plan)
        self.assertEqual(self.source.read_text(), content)
        self.assertEqual(list(self.source.parent.iterdir()), [self.source])

    def test_checks_only_example(self):
        self.source.write_bytes(CLI.with_name("verify-only.yml").read_bytes())
        self.assertIn("(checks only)", self.cli("check"))
        self.assertNotIn("r2.publish", self.cli("plan"))
        self.cli("check", "--release", valid=False)
        self.cli("plan", "--release", valid=False)

    def test_tag_only_schema(self):
        schema = json.loads(CLI.with_name("ci.schema.json").read_text())
        self.assertEqual(schema["properties"]["triggers"]["const"], ["tag"])

    def test_invalid_input_and_unsupported_commands(self):
        self.cli("check", valid=False)
        self.source.write_bytes(b"\xff")
        self.cli("check", valid=False)
        self.source.write_text(CHECKS + "#" * 65536)
        self.cli("plan", valid=False)
        self.source.write_text(CHECKS + RELEASE)
        for command in ("build", "diff"):
            self.cli(command, valid=False)
        self.cli("plan", "--output", "ignored", valid=False)

    def test_separate_checks_cannot_replace_required_validation(self):
        partial = CHECKS.replace(", go.test", "")
        separate = EXTRA.replace("go.vet, go.race", "go.test")
        self.source.write_text(partial + separate + RELEASE)
        self.cli("check", valid=False)

    def test_invalid_documents_are_rejected(self):
        for label, source in {
            "unsupported API": CHECKS.replace("v1", "v2"),
            "wrong order": CHECKS.replace("go.build, go.test", "go.test, go.build") + RELEASE,
            "unknown trigger": CHECKS.replace("[tag]", "[push]"),
            "manual trigger": CHECKS.replace("[tag]", "[manual]"),
            "validated trigger": CHECKS.replace("[tag]", "[validated]"),
            "duplicate trigger": CHECKS.replace("[tag]", "[tag, tag]"),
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
            "expression": CHECKS.replace("Registry release", "${{ secrets.EXAMPLE }}"),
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
