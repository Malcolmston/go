"""Run with unittest from this directory. The image build also runs the Go smoke test."""
import base64
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "../../../tools/portci"),
                str(HERE / "../../release-publisher")]
import server

CONFIG = """api: goported/v1
name: GoPorted verified release publishing
triggers: [tag]
go: '1.25.2'
stages:
  - id: validate
    steps: [git.checkout, go.verify, go.build, go.test]
  - id: stage
    steps: [git.checkout, go.stage]
  - id: publish
    steps: [approval.owner, r2.publish, registry.verify]
"""
IDENTITY = {"module": "goported.com/lodash", "version": "v1.2.3", "commit": "a" * 40}
JOB = dict(IDENTITY, config=CONFIG)


class TraceTests(unittest.TestCase):
    def setUp(self):
        self.trace = []

    def fixture(self, script, label="go.test", timeout=3):
        # Exercise only the fixed fixture below. Unprivileged developer hosts
        # cannot apply Linux identity settings but can test the pipe/timeout.
        popen = subprocess.Popen

        def spawn(args, **kwargs):
            self.assertTrue(kwargs["start_new_session"])
            self.assertEqual(kwargs["user"], 12199)
            if os.geteuid():
                for key in ("user", "group", "extra_groups"):
                    kwargs.pop(key)
            return popen(args, **kwargs)

        with tempfile.TemporaryDirectory() as folder, patch.object(subprocess, "Popen", spawn):
            root = Path(folder).resolve()
            root.chmod(0o755)
            command = root / "fixture.py"
            command.write_text(script)
            command.chmod(0o644)
            server.run(label, [sys.executable, "-I", "-u", str(command)], 12199,
                       server.clean_env(root / "home"), root, time.monotonic() + timeout, self.trace)

    def test_command_timing_and_status(self):
        self.fixture("import os, sys, time; print(os.getcwd()); print('validated', file=sys.stderr); time.sleep(.03)",
                     "go.stage (source and public Go checksum)")
        row, = self.trace
        self.assertEqual(row["node"], "receipt")
        self.assertIn("$WORK/fixture.py", row["command"])
        self.assertEqual(row["log"], "$WORK\nvalidated")
        self.assertEqual(row["status"], "done")
        self.assertEqual(row["exitCode"], 0)
        self.assertGreaterEqual(row["durationMs"], 25)
        self.assertNotIn("error", row)

    def test_failed_command_bounds_and_scrubs_output(self):
        with self.assertRaisesRegex(server.Reject, r"go.test failed"):
            self.fixture(r"""
import sys
print('spam\n' * 100000)
print('Authorization: Bearer sentinel')
print('GITHUB_TOKEN=sentinel')
print('https://user:sentinel@example.com')
print('https://example.com/?foo=sentinel')
print('sk-sentinel1234567890')
print('\x1b[91mFAIL\x1b[0m at main.go:18\x00', file=sys.stderr)
sys.exit(7)
""")
        row, = self.trace
        self.assertEqual(row["node"], "validate")
        self.assertEqual(row["exitCode"], 7)
        self.assertEqual(row["status"], "failed")
        self.assertIn("exit 7", row["error"])
        self.assertTrue(row["truncated"])
        self.assertLessEqual(len(row["log"]), server.LOG_CHARS)
        self.assertTrue(row["log"].endswith("FAIL at main.go:18"))
        self.assertNotIn("sentinel", row["log"])
        self.assertNotIn("\x1b", row["log"])

    def test_timeout_preserves_partial_log(self):
        with self.assertRaisesRegex(server.Reject, "timeout"):
            self.fixture("import time; print('started'); time.sleep(30)", timeout=.8)
        row, = self.trace
        self.assertIsNone(row["exitCode"])
        self.assertEqual(row["status"], "failed")
        self.assertEqual(row["log"], "started")
        self.assertIn("timeout", row["error"])

    def test_trace_bounds_prioritize_failure(self):
        row = dict(status="done", durationMs=3, command="go test ./...", log="漢" * server.LOG_CHARS)
        steps = [row.copy() for _ in range(71)]
        steps.append(dict(row, status="failed"))
        trace = server.fit_trace(steps)
        self.assertEqual(len(trace), 72)
        self.assertLessEqual(len(json.dumps(trace)), server.TRACE_BYTES)
        self.assertTrue(trace[0]["truncated"])
        self.assertEqual(trace[-1]["log"], row["log"])

    def test_http_returns_steps_on_success_and_failure(self):
        def job(data, trace):
            trace.append(dict(status="done", log="verified"))
            if data["reject"]:
                raise server.Reject("fixture failed")
            return {"ok": True}

        for reject in (True, False):
            body = json.dumps({"reject": reject}).encode()
            request = SimpleNamespace(path="/run", server=SimpleNamespace(consumed=False), rfile=BytesIO(body),
                                      headers={"Content-Length": str(len(body))}, reply=Mock())
            with patch.object(server, "execute", job):
                server.Handler.do_POST(request)
            status, response = request.reply.call_args.args
            self.assertEqual(status, 422 if reject else 200)
            self.assertEqual(response["trace"], [dict(status="done", log="verified")])
            self.assertEqual(response["ok"], not reject)


class RunnerTests(unittest.TestCase):
    def test_validated_release_only(self):
        self.assertEqual(server.request_plan(JOB).go, "1.25.2")
        for change in ({"commit": "a" * 39}, {"module": "another.site/test"},
                       {"version": "v2.0.0"}, {"dryRun": "true"},
                       {"config": CONFIG.replace("tag]", "validated]")},
                       {"config": CONFIG.replace("1.25.2", "1.25.3")},
                       {"config": CONFIG.replace("approval.owner, ", "")},
                       {"config": CONFIG.replace("go.test", "run: echo")},
                       {"config": CONFIG + "triggers: [tag]\n"}):
            with self.subTest(change=change), self.assertRaises(server.Reject):
                server.request_plan(JOB | change)

    def test_canary_only_allows_missing_file(self):
        with tempfile.TemporaryDirectory() as folder:
            repo = Path(folder)
            canary = dict(JOB, dryRun=True)
            server.validate_tree(repo, canary)
            with self.assertRaises(server.Reject):
                server.validate_tree(repo, JOB)
            path = repo / ".goported" / "ci.yml"
            path.parent.mkdir()
            path.write_text(CONFIG)
            server.validate_tree(repo, JOB)
            path.write_text(CONFIG + "# different bytes")
            with self.assertRaises(server.Reject):
                server.validate_tree(repo, canary)
            path.unlink()
            path.symlink_to("missing")
            with self.assertRaises(server.Reject):
                server.validate_tree(repo, canary)

    def test_result_binds_release_files(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder)
            h = "h1:" + base64.b64encode(bytes(32)).decode()
            manifest = dict(IDENTITY, sum=h, goModSum=h)
            (out / "source.json").write_text(json.dumps(manifest))
            for ext in ("zip", "mod", "info"):
                (out / ("release." + ext)).write_bytes(ext.encode())
            result = server.result_from(out, JOB)
            self.assertFalse(result["dryRun"])
            self.assertEqual(base64.b64decode(result["files"]["zip"]), b"zip")
            with self.assertRaises(server.Reject):
                server.result_from(out, dict(JOB, commit="b" * 40))
            with patch.object(server, "MAX_FILES", 4), self.assertRaises(server.Reject):
                server.result_from(out, JOB)

    def test_clean_environment(self):
        with patch.dict(os.environ, R2_KEY="sentinel", GOFLAGS="-exec=custom"):
            env = server.clean_env(Path("/home"))
        self.assertNotIn("R2_KEY", env)
        self.assertEqual(env["GOTOOLCHAIN"], "local")
        self.assertEqual(env["GOVCS"], "*:off")
        self.assertNotIn("custom", env["GOFLAGS"])

    @unittest.skipUnless(sys.platform == "linux", "requires Linux seccomp")
    def test_offline_policy(self):
        options = {} if os.getuid() else dict(user=12199, group=12199, extra_groups=[])
        subprocess.run([sys.executable, "-I", "-c", """
import errno, socket, subprocess, sys
sys.path.insert(0, sys.argv[1])
import offline
offline.isolate()
subprocess.run(['/bin/true'], check=True)
try:
    socket.socket()
except PermissionError as e:
    assert e.errno == errno.EPERM
else:
    raise AssertionError('sockets must be blocked')
""", str(HERE)], check=True, timeout=10, **options)

    @unittest.skipUnless(os.geteuid() == 0 and Path("/seed").is_dir(), "image build only")
    def test_image_go_verify_build_test(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            root.chmod(0o711)
            repo = root / "fixture"
            repo.mkdir(mode=0o755)
            (repo / "go.mod").write_text("module goported.com/fixture\n\ngo 1.25.2\n")
            (repo / "fixture.go").write_text("package fixture\n")
            (repo / "fixture_test.go").write_text("""package fixture
import ("os"; "syscall"; "testing")
func TestIsolation(t *testing.T) {
    if os.Geteuid() == 0 || os.Getenv("GOPROXY") != "off" { t.Fatal("bad process identity") }
    if os.WriteFile("changed", nil, 0600) == nil { t.Fatal("source is writable") }
    if _, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_STREAM, 0); err != syscall.EPERM {
        t.Fatal("network policy missing")
    }
}
""")
            job = server.request_plan(JOB).stages[0]
            trace = []
            server.check_job(root, repo, job, 12100, time.monotonic() + 120, trace)
            self.assertEqual([r["label"] for r in trace], [
                "cache setup", "dependency download", "go.verify", "go.build", "go.test"
            ])
            self.assertTrue(all(r["exitCode"] == 0 and r["status"] == "done" for r in trace))
            self.assertIn("offline.py", trace[-1]["command"])
            self.assertIn("go test -count=1 ./...", trace[-1]["command"])
            self.assertIn("goported.com/fixture", trace[-1]["log"])


if __name__ == "__main__":
    unittest.main()
