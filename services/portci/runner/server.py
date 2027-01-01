"""One-shot, internal PortCI validator. No registry credentials or publish API."""
import base64
import json
import os
import signal
import stat
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import yaml
import language

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "release-publisher"))
import source

GO = "1.25.2"
MAX_JOB_SECONDS = 240
MAX_BODY = 256 << 10
MAX_RESULT = 20 << 20
MAX_FILES = 14 << 20
SOURCE_UID = 12001
PY = "/usr/bin/python3"
GO_BIN = "/usr/local/go/bin/go"
COMPILE = {
    "go.verify": ["mod", "verify"],
    "go.build": ["build", "-o", "/dev/null", "./..."],
    "go.test": ["test", "-count=1", "./..."],
    "go.race": ["test", "-count=1", "-race", "./..."],
    "go.vet": ["vet", "./..."],
}


class Reject(Exception):
    pass


def request_plan(data):
    if not isinstance(data, dict):
        raise Reject("expected a JSON object")
    fields = ("module", "version", "commit", "config")
    if any(not isinstance(data.get(k), str) for k in fields):
        raise Reject("module, version, commit and config are required strings")
    if type(data.get("dryRun", False)) is not bool:
        raise Reject("dryRun must be boolean")
    try:
        source.validate(data["module"], data["version"], data["commit"])
        if len(data["config"].encode()) > 65536:
            raise Reject("YAML exceeds 64 KiB")
        plan = language.parse(yaml.load(data["config"], Loader=language.StrictLoader))
    except (ValueError, yaml.YAMLError) as exc:
        raise Reject("invalid module, tag, commit or YAML") from exc
    if "tag" not in plan.triggers or plan.stages[-1].steps != language.PUBLICATION:
        raise Reject("a tag-triggered, approval-gated release definition is required")
    if plan.go != GO:
        raise Reject("unsupported pinned Go version")
    return plan


def validate_tree(repo, data):
    # Only the exact tagged configuration can authorize a real run. Historical
    # canaries may lack the file. A different file never passes, even in dry run.
    root = repo / ".goported"
    config = root / "ci.yml"
    if root.is_symlink() or config.is_symlink() or (repo / "go.mod").is_symlink():
        raise Reject("metadata cannot be a symlink")
    if not config.exists() and data.get("dryRun") is True:
        return
    if not config.is_file() or config.stat().st_size > 65536 or config.read_bytes() != data["config"].encode():
        raise Reject("tag does not contain this .goported/ci.yml")


def clean_env(home):
    return {
        "HOME": str(home), "TMPDIR": str(home), "LANG": "C.UTF-8",
        "PATH": "/usr/local/go/bin:/usr/bin:/bin", "GIT_TERMINAL_PROMPT": "0",
        "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
        "GOENV": "off", "GOWORK": "off", "GOTOOLCHAIN": "local",
        "GOMAXPROCS": "2", "GOFLAGS": "-p=2 -buildvcs=false",
        "GOVCS": "*:off", "GOAUTH": "off", "GOTELEMETRY": "off",
        "GOSUMDB": "sum.golang.org", "GONOSUMDB": "none", "GONOPROXY": "none",
        "GOPROXY": "https://proxy.golang.org", "GOPRIVATE": "",
        "GOMODCACHE": str(home / "modules"), "GOCACHE": str(home / "cache"),
    }


def home_for(root, uid, mode=0o700):
    home = root / str(uid)
    home.mkdir(mode=mode)
    os.chmod(home, mode)
    os.chown(home, uid, uid)
    return home


def run(label, args, uid, env, cwd, deadline):
    if uid <= 0:
        raise Reject("invalid child identity")
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise Reject(label + " timeout")
    # No shell, credentials, file descriptors or package-generated output cross
    # the process boundary. The supervisor remains the only privileged process.
    with subprocess.Popen(
        args, user=uid, group=uid, extra_groups=[], cwd=cwd, env=env, umask=0o022,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        close_fds=True, start_new_session=True,
    ) as proc:
        try:
            ret = proc.wait(timeout=remaining)
        except subprocess.TimeoutExpired as exc:
            raise Reject(label + " timeout") from exc
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
    if ret:
        raise Reject(label + " failed")


def check_job(root, repo, job, uid, deadline):
    home = home_for(root, uid)
    env = clean_env(home)
    run("cache setup", ["/bin/cp", "-R", "--reflink=auto", "/seed", str(home / "cache")],
        uid, env, home, deadline)
    # Download dependencies using only metadata. Go cannot invoke VCS, load a
    # workspace, fetch alternate toolchains or execute repository commands here.
    # Go deliberately ignores go.mod at the root of TMPDIR.
    metadata = home / "metadata"
    metadata.mkdir()
    os.chown(metadata, uid, uid)
    for name in ("go.mod", "go.sum"):
        path = repo / name
        if path.is_symlink():
            raise Reject("module metadata cannot be a symlink")
        if path.is_file():
            if path.stat().st_size > 16 << 20:
                raise Reject("module metadata exceeds size limit")
            dest = metadata / name
            dest.write_bytes(path.read_bytes())
            os.chown(dest, uid, uid)
    run("dependency download", [GO_BIN, "mod", "download", "all"], uid, env, metadata, deadline)
    # Packages read the fetcher's pristine tree. Each check job has its own
    # writable module/build cache and UID, with a kernel-enforced socket ban.
    env.update(GOPROXY="off", GOFLAGS="-p=2 -buildvcs=false -mod=readonly")
    for op in job.steps[1:]:
        run(op, [PY, "-I", str(HERE / "offline.py"), *COMPILE[op]],
            uid, env, repo, deadline)


def result_from(out, data):
    manifest = out / "source.json"
    if manifest.is_symlink() or manifest.stat().st_size > 4096:
        raise Reject("invalid staged manifest")
    summary = json.loads(manifest.read_bytes())
    if not isinstance(summary, dict) or set(summary) != {"module", "version", "commit", "sum", "goModSum"}:
        raise Reject("invalid staged manifest")
    for key in ("sum", "goModSum"):
        value = summary[key]
        if not isinstance(value, str) or not value.startswith("h1:"):
            raise Reject("invalid staged checksum")
        try:
            if len(base64.b64decode(value[3:], validate=True)) != 32:
                raise Reject("invalid staged checksum")
        except ValueError as exc:
            raise Reject("invalid staged checksum") from exc
    if any(summary.get(k) != data[k] for k in ("module", "version", "commit")):
        raise Reject("staged release identity mismatch")
    files, total = {}, 0
    for ext in ("info", "mod", "zip"):
        p = out / ("release." + ext)
        info = p.lstat()
        total += info.st_size
        if not stat.S_ISREG(info.st_mode) or not info.st_size or total > MAX_FILES:
            raise Reject("invalid release files or total exceeds 14 MiB")
        files[ext] = base64.b64encode(p.read_bytes()).decode("ascii")
    return {"ok": True, "dryRun": data.get("dryRun", False), "source": summary, "files": files}


def execute(data):
    plan = request_plan(data)
    deadline = time.monotonic() + MAX_JOB_SECONDS
    with tempfile.TemporaryDirectory(prefix="portci-") as folder:
        root = Path(folder)
        os.chmod(root, 0o711)
        origin = home_for(root, SOURCE_UID, 0o711)
        repo, out = origin / "src", origin / "staged"
        env = clean_env(origin)
        values = [data["module"], data["version"], data["commit"]]
        run("git.checkout (repository, license, tag, main ancestry)",
            [PY, "-I", str(HERE / "release-publisher/source.py"), *values, str(repo)],
            SOURCE_UID, env, origin, min(deadline, time.monotonic() + 90))
        validate_tree(repo, data)
        for i, job in enumerate(plan.stages[:-1]):
            until = min(deadline, time.monotonic() + 60 * job.timeout)
            if job.steps == language.STAGING:
                run("go.stage (source and public Go checksum)",
                    ["/usr/local/bin/portci-stage", str(repo), *values, str(out)],
                    SOURCE_UID, env, origin, until)
            else:
                check_job(root, repo, job, 12100 + i, until)
        return result_from(out, data)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        pass

    def reply(self, code, data):
        body = json.dumps(data, separators=(",", ":")).encode()
        if len(body) > MAX_RESULT:
            code, body = 413, b'{"ok":false,"error":"response too large"}'
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/", "/health"):
            return self.reply(200, {"ok": True, "go": GO})
        self.reply(404, {"ok": False, "error": "unknown route"})

    def do_POST(self):
        if self.path != "/run":
            return self.reply(404, {"ok": False, "error": "unknown route"})
        if self.server.consumed:
            return self.reply(409, {"ok": False, "error": "runner already used"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= MAX_BODY or self.headers.get("Transfer-Encoding"):
                raise Reject("fixed-length job request required, maximum 256 KiB")
            data = json.loads(self.rfile.read(n))
        except (Reject, ValueError, RecursionError):
            return self.reply(400, {"ok": False, "error": "invalid job request"})
        self.server.consumed = True
        try:
            result = execute(data)
        except Reject as exc:
            return self.reply(422, {"ok": False, "error": str(exc)})
        except Exception as exc:
            print("PortCI runner error:", type(exc).__name__, file=sys.stderr)
            return self.reply(500, {"ok": False, "error": "runner unavailable"})
        self.reply(200, result)


if __name__ == "__main__":
    with HTTPServer(("0.0.0.0", 8080), Handler) as server:
        server.consumed = False
        server.serve_forever()
