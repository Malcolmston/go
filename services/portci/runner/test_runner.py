"""Run with unittest from this directory. The image build also runs the Go smoke test."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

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
            root = Path(folder)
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
            server.check_job(root, repo, job, 12100, time.monotonic() + 120)


if __name__ == "__main__":
    unittest.main()
