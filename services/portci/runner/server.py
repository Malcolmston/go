"""One-shot, internal PortCI validator. No registry credentials or publish API."""
import base64
import json
import os
import re
import selectors
import shlex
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


# Child output is untrusted and this trace is public. Capture only a rolling
# diagnostic tail, never the job, process environment, or release files.
CAPTURE_BYTES = 16 << 10
LOG_CHARS = 2048
TRACE_BYTES = 56 << 10
ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
SENSITIVE = re.compile(
    r"""(?ix)
    (?:authorization|cookie|token|password|passwd|secret|api[_-]?key|private[_-]?key|
       access[_-]?key(?:[_-]?id)?|credential|signature)["']?\s*[:=]
    |(?:bearer|basic)\s+\S{6,}
    |(?:github_pat_|gh[pousr]_|sk-|AKIA)[a-z0-9_-]{12,}
    |://[^\s/]*@|https?://\S*\?
    |[a-z0-9+/_=-]{64,}
    """
)


def public_log(buffer, work, truncated):
    text = bytes(buffer).decode("utf-8", "replace")
    if truncated:
        # A capture may begin halfway through a sensitive value.
        text = text.partition("\n")[2]
    text = ANSI.sub("", text).replace(str(work), "$WORK")
    text = "".join(c for c in text if c.isprintable() or c in "\n\t")
    if "PRIVATE KEY-----" in text:
        return "[private key output redacted]", True
    lines = ["[redacted]" if SENSITIVE.search(line) else line for line in text.splitlines()]
    log = "\n".join(lines).strip()
    if len(log) > LOG_CHARS:
        log = log[:900] + "\n…\n" + log[-1100:]
        truncated = True
    return log, truncated


def fit_trace(trace):
    # Retain every invocation and prioritize diagnostics from the failed check.
    remaining = TRACE_BYTES - len(json.dumps(trace))
    if remaining < 0:
        for row in trace:
            if remaining >= 0:
                break
            if row["log"] and row["status"] == "done":
                remaining += len(json.dumps(row["log"])) - 24
                row.update(log="", truncated=True)
    return trace


def read_output(proc, deadline, buffer):
    """Drain continuously without communicate() buffering arbitrary child output."""
    truncated = False
    with selectors.DefaultSelector() as selector:
        selector.register(proc.stdout, selectors.EVENT_READ)
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise subprocess.TimeoutExpired(proc.args, 0)
            if not selector.select(min(remaining, 0.1)):
                # An inherited write end must not keep an exited command alive.
                if proc.poll() is not None:
                    break
                continue
            chunk = os.read(proc.stdout.fileno(), CAPTURE_BYTES)
            if not chunk:
                break
            buffer.extend(chunk)
            if len(buffer) > CAPTURE_BYTES:
                del buffer[:-CAPTURE_BYTES]
                truncated = True
    return proc.wait(timeout=max(0, deadline - time.monotonic())), truncated


def run(label, args, uid, env, cwd, deadline, trace=None):
    if uid <= 0:
        raise Reject("invalid child identity")
    start = time.monotonic()
    if start >= deadline:
        raise Reject(label + " timeout")
    work = Path(env["HOME"]).parent
    buffer = bytearray()
    code, error, truncated = None, None, False
    # No shell. Only stdout and stderr reach the supervisor, via a bounded pipe.
    with subprocess.Popen(
        args, user=uid, group=uid, extra_groups=[], cwd=cwd, env=env, umask=0o022,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        close_fds=True, start_new_session=True,
    ) as proc:
        try:
            code, truncated = read_output(proc, deadline, buffer)
            if code:
                error = label + " failed"
        except subprocess.TimeoutExpired:
            error = label + " timeout"
            truncated = len(buffer) == CAPTURE_BYTES
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
    if trace is not None:
        duration = round((time.monotonic() - start) * 1000)
        command = shlex.join(args).replace(str(work), "$WORK")
        if args[:3] == [PY, "-I", str(HERE / "offline.py")]:
            command += "\n" + shlex.join(["go", *args[3:]])
        log, truncated = public_log(buffer, work, truncated)
        row = {
            "node": "receipt" if label.startswith("go.stage") else "validate",
            "label": label, "command": command, "durationMs": duration,
            "exitCode": code, "status": "failed" if error else "done", "log": log,
        }
        if truncated:
            row["truncated"] = True
        if error:
            row["error"] = error if code is None else f"{error} (exit {code})"
        trace.append(row)
    if error:
        raise Reject(error)


def check_job(root, repo, job, uid, deadline, trace=None):
    home = home_for(root, uid)
    env = clean_env(home)
    run("cache setup", ["/bin/cp", "-R", "--reflink=auto", "/seed", str(home / "cache")],
        uid, env, home, deadline, trace)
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
    run("dependency download", [GO_BIN, "mod", "download", "all"], uid, env, metadata, deadline, trace)
    # Packages read the fetcher's pristine tree. Each check job has its own
    # writable module/build cache and UID, with a kernel-enforced socket ban.
    env.update(GOPROXY="off", GOFLAGS="-p=2 -buildvcs=false -mod=readonly")
    for op in job.steps[1:]:
        run(op, [PY, "-I", str(HERE / "offline.py"), *COMPILE[op]],
            uid, env, repo, deadline, trace)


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


def execute(data, trace=None):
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
            SOURCE_UID, env, origin, min(deadline, time.monotonic() + 90), trace)
        validate_tree(repo, data)
        for i, job in enumerate(plan.stages[:-1]):
            until = min(deadline, time.monotonic() + 60 * job.timeout)
            if job.steps == language.STAGING:
                run("go.stage (source and public Go checksum)",
                    ["/usr/local/bin/portci-stage", str(repo), *values, str(out)],
                    SOURCE_UID, env, origin, until, trace)
            else:
                check_job(root, repo, job, 12100 + i, until, trace)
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
        trace = []
        try:
            result = execute(data, trace)
        except Reject as exc:
            return self.reply(422, {"ok": False, "error": str(exc), "trace": fit_trace(trace)})
        except Exception as exc:
            print("PortCI runner error:", type(exc).__name__, file=sys.stderr)
            return self.reply(500, {"ok": False, "error": "runner unavailable", "trace": fit_trace(trace)})
        self.reply(200, {**result, "trace": fit_trace(trace)})


if __name__ == "__main__":
    with HTTPServer(("0.0.0.0", 8080), Handler) as server:
        server.consumed = False
        server.serve_forever()
