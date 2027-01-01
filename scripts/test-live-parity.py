"""Regression tests for evidence checking; no external package downloads."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("live_parity", Path(__file__).with_name("run-live-parity.py"))
lp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lp)


class Evidence(unittest.TestCase):
    def test_report_counts(self):
        self.assertEqual(lp.report_counts({"cases": 4, "match": 2, "differs": 1, "deviations": 1}),
                         {"total": 4, "match": 2, "mismatch": 1, "deviations": 1, "errors": 0})
        self.assertEqual(lp.report_counts({"mode": "live", "cases": {"total": 2, "matched": 1, "mismatched": 1}})["match"], 1)

    def test_rejects_missing_partial_or_replayed_report(self):
        for report in [
            {}, {"cases": 10, "match": 1, "mismatch": 1},
            {"cases": 0, "match": 0, "mismatch": 0},
            {"cases": 4, "match": 0, "mismatch": 0, "deviations": 4},
            {"cases": 1, "match": 1, "mismatch": 0, "mode": "golden"},
        ]:
            with self.subTest(report=report), self.assertRaises(ValueError):
                lp.report_counts(report)

    def test_skip_does_not_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "run.log"
            log.write_text(json.dumps({"Action": "skip", "Test": "TestParity"}) + "\n")
            self.assertFalse(lp.top_level_test_completed(log, "TestParity"))
            log.write_text(json.dumps({"Action": "skip", "Test": "TestParity/deviation"}) + "\n")
            self.assertFalse(lp.top_level_test_completed(log, "TestParity"))
            with log.open("a") as f:
                f.write(json.dumps({"Action": "pass", "Test": "TestParity"}) + "\n")
            self.assertTrue(lp.top_level_test_completed(log, "TestParity"))

    def test_stale_report_is_not_used(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            directory = root / "parity" / "fixture"
            directory.mkdir(parents=True)
            old = b'{"cases":1,"match":1,"mismatch":0}'
            (directory / "parity.json").write_bytes(old)
            (directory / "go.mod").write_text("module fixture\n")
            with patch.object(lp, "use_local_port", return_value=["github.com/malcolmston/fixture"]), \
                 patch.object(lp, "setup"), patch.object(lp, "run", return_value=0), \
                 patch.object(lp, "top_level_test_completed", return_value=True):
                result = lp.execute(root, ("fixture", "node", False), root / "out", {}, {"PATH": ""})
            self.assertEqual(result["status"], "incomplete")
            self.assertIn("no fresh report", result["reason"])
            self.assertEqual((directory / "parity.json").read_bytes(), old)

    def test_discover_nested_and_native(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ["fixture", "fixture/nested/other"]:
                d = root / "parity" / name
                (d / "node").mkdir(parents=True)
                (d / "go.mod").touch()
                (d / "parity_test.go").touch()
            discovered = list(lp.discover(root))
            self.assertIn(("fixture", "node", False), discovered)
            self.assertIn(("fixture/nested/other", "node", False), discovered)
            self.assertIn(("zod", "node", True), discovered)


if __name__ == "__main__":
    unittest.main()
