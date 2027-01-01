#!/usr/bin/env python3
"""Run checked-in differential harnesses against checked-out Go modules.

This command is intended for disposable CI checkouts. It never reuses a prior
report as a live result, and never silently counts skipped suites as passing.
Existing report and harness go.mod/go.sum files are restored after each run.
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
RUNTIMES = ("node", "python", "java", "ruby", "elixir", "rust", "c")
NATIVE = {
    "commander": ("parity", ["go", "test", "-json", "-count=1", "-run", "^TestParityLive$", "."],
                  "parity.json", {"COMMANDER_PARITY": "1", "COMMANDER_PARITY_REPORT": "1"}),
    "jsonpatch": ("parity", ["npm", "run", "parity"], "parity/parity.json", {}),
    "xmlparser": ("parity", ["npm", "test"], "parity.json", {}),
    "zod": (".", ["go", "test", "-json", "-count=1", "-run", "^TestUpstreamParity$", "."],
            "parity.json", {"RUN_UPSTREAM_PARITY": "1"}),
}
PYTHON_PINS = {
    "algebra": "sympy==1.14.0",
    "matplotlib": "matplotlib==3.10.0",
    "pandas": "pandas==2.3.3",
    "streamlit": "streamlit==1.61.1",
}


def discover(root):
    # A nested harness is an independent Go module, not part of its parent's score.
    parity = root / "parity"
    for gomod in sorted([*parity.glob("*/go.mod"), *parity.glob("*/nested/*/go.mod")]):
        directory = gomod.parent
        if not (directory / "parity_test.go").is_file():
            continue
        kinds = [kind for kind in RUNTIMES if (directory / kind).is_dir()]
        if len(kinds) != 1:
            raise ValueError(f"{directory}: expected exactly one upstream runtime, got {kinds}")
        yield (directory.relative_to(root / "parity").as_posix(), kinds[0], False)
    for name in sorted(NATIVE):
        yield (name, "node", True)


def sources(root):
    result = {}
    for mod in [*root.glob("*/go.mod"), *root.glob("react/reactcli/go.mod")]:
        match = re.search(r"^module\s+(\S+)", mod.read_text(), re.M)
        if match and mod.parent.name not in ("parity", "gendocs", "genparity"):
            result[match.group(1)] = mod.parent.resolve()
    return result


def git_head(path):
    try:
        return subprocess.check_output(["git", "-C", str(path), "rev-parse", "HEAD"],
                                       stderr=subprocess.DEVNULL, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def run(cmd, cwd, env, log, timeout=900):
    log.write(("\n$ " + " ".join(map(str, cmd)) + "\n").encode())
    log.flush()
    return subprocess.run(cmd, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT,
                          timeout=timeout, check=False).returncode


def checked(cmd, cwd, env, log, timeout=900):
    code = run(cmd, cwd, env, log, timeout)
    if code:
        raise RuntimeError(f"{cmd[0]} setup exited {code}")


def save(paths):
    return {path: path.read_bytes() if path.is_file() else None for path in paths}


def restore(saved):
    for path, contents in saved.items():
        if contents is None:
            path.unlink(missing_ok=True)
        else:
            path.write_bytes(contents)


def use_local_port(directory, local, env, log):
    mod = json.loads(subprocess.check_output(["go", "mod", "edit", "-json"], cwd=directory, env=env))
    used = []
    for req in mod.get("Require") or []:
        name = req["Path"]
        if not name.startswith(("github.com/malcolmston/", "goported.com/")):
            continue
        # The checked-out Go port, not the last published version.
        if name not in local:
            if req.get("Indirect"):
                continue
            raise RuntimeError(f"local source not checked out: {name}")
        used.append(name)
    if not used:
        raise RuntimeError("no local Go port dependency found")
    # Replace transitively imported family modules as well.
    checked(["go", "mod", "edit", *[f"-replace={name}={path}" for name, path in sorted(local.items())]],
            directory, env, log)
    return used


def setup(directory, kind, name, env, log):
    if kind == "node":
        node = directory / "node"
        command = ["npm", "ci"] if (node / "package-lock.json").is_file() else ["npm", "install"]
        checked(command + ["--no-audit", "--no-fund"], node, env, log)
    elif kind == "python":
        py = directory / "python"
        venv = py / ".venv"
        checked(["python3", "-m", "venv", str(venv)], directory, env, log)
        python = str(venv / "bin" / "python")
        env["PATH"] = str(venv / "bin") + os.pathsep + env["PATH"]
        req = py / "requirements.txt"
        args = ["-r", str(req)] if req.is_file() else [PYTHON_PINS[name]]
        checked([python, "-m", "pip", "install", "--disable-pip-version-check", *args], directory, env, log)
    elif kind == "elixir":
        checked(["mix", "local.hex", "--force"], directory, env, log)
        checked(["mix", "local.rebar", "--force"], directory, env, log)


def report_counts(report):
    def number(obj, *keys, default=None):
        for key in keys:
            value = obj.get(key)
            if type(value) is int and value >= 0:
                return value
        return default
    fields = report.get("cases")
    obj = fields if isinstance(fields, dict) else report
    total = number(obj, "total", "cases")
    match = number(obj, "match", "matched", "passed", "parityMatch")
    mismatch = number(obj, "mismatch", "mismatched", "differs", "differ", "failed", "parityMismatch")
    deviations = number(obj, "deviations", "skipped", default=0)
    errors = number(obj, "harnessErrors", "errored", "errors", default=0)
    if total is None or match is None or mismatch is None or total <= 0:
        raise ValueError("report missing positive case total or comparison counts")
    if match + mismatch + deviations + errors != total or match + mismatch == 0:
        raise ValueError("report has incomplete or inconsistent comparison counts")
    if report.get("mode") not in (None, "live"):
        raise ValueError("report is not live")
    return {"total": total, "match": match, "mismatch": mismatch,
            "deviations": deviations, "errors": errors}


def top_level_test_completed(log_path, name):
    # A successful go test exit code can still mean the entire test was skipped.
    found = False
    with log_path.open(errors="replace") as log:
        for line in log:
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            test = event.get("Test", "")
            if test == name and event.get("Action") in ("pass", "fail"):
                found = True
            if test == name and event.get("Action") == "skip":
                return False
    return found


def execute(root, task, output, local, base_env, prepared=False):
    name, kind, native = task
    directory = root / name if native else root / "parity" / name
    output_dir = output / name
    output_dir.mkdir(parents=True, exist_ok=True)
    log_path = output_dir / "run.log"
    env = dict(base_env, GOWORK="off", GOFLAGS="-mod=mod", PARITY_REQUIRE_LIVE="1",
               PARITY_GOLDEN="0", PARITY_CROSS="0")
    if native:
        install_dir, cmd, relative_report, switches = NATIVE[name]
        report_path = directory / relative_report
        env.update(switches)
    else:
        cmd = ["go", "test", "-json", "-count=1", "-timeout=12m"]
        if name not in ("pdfkit", "matplotlib"):
            cmd += ["-run", "^TestParity$"]
        cmd += ["."]
        report_path = directory / "parity.json"
    saved = save([report_path, directory / "go.mod", directory / "go.sum"])
    result = {"harness": name, "runtime": kind, "native": native, "status": "incomplete",
              "sourceCommit": base_env.get("GITHUB_SHA") or git_head(root), "runId": base_env.get("GITHUB_RUN_ID", ""),
              "startedAt": dt.datetime.now(dt.timezone.utc).isoformat()}
    try:
        report_path.unlink(missing_ok=True)
        with log_path.open("wb") as log:
            if native:
                checked(["npm", "ci", "--no-audit", "--no-fund"], directory / install_dir, env, log)
                result["localModules"] = [f"github.com/malcolmston/{name}"]
                # Commander and Zod invoke go test in the module root.
                cwd = directory if cmd[0] == "go" else directory / install_dir
            else:
                result["localModules"] = use_local_port(directory, local, env, log)
                if prepared:
                    if kind == "python":
                        venv = directory / "python" / ".venv" / "bin"
                        if not (venv / "python").is_file():
                            raise RuntimeError("prepared Python environment missing")
                        env["PATH"] = str(venv) + os.pathsep + env["PATH"]
                else:
                    setup(directory, kind, name, env, log)
                cwd = directory
            result["goSourceCommits"] = {name: git_head(local.get(name, directory)) for name in result["localModules"]}
            # All comparison commands execute their own upstream runner and Go runner.
            exit_code = run(cmd, cwd, env, log, 900)
            result["exitCode"] = exit_code
        if cmd[0] == "go":
            test = ("TestParityLive" if name == "commander" else "TestUpstreamParity"
                    if name == "zod" else "TestParity")
            if not top_level_test_completed(log_path, test):
                raise ValueError("upstream parity test did not complete (possibly skipped)")
        if re.search(r'(?:upstream runner:|go runner:|reply id mismatch:|runner closed its output|broken pipe|ModuleNotFoundError:|cannot load such file --)', log_path.read_text(errors='replace'), re.I):
            raise ValueError('comparison subprocess failed')
        if not report_path.is_file():
            raise ValueError("no fresh report produced")
        report = json.loads(report_path.read_text())
        (output_dir / "parity.json").write_text(json.dumps(report, indent=2) + "\n")
        deviation_only_exit = False
        if name == "socket.io":
            # This legacy report counts tagged deviations in both its match/
            # mismatch totals. Normalize using actual failed IDs and the fixed
            # checked-in case metadata, never by subtracting an assumed number.
            cases = [c for file in sorted((directory/"cases").glob("*.json"))
                     for c in json.loads(file.read_text())["cases"]]
            ids = {c["id"] for c in cases}
            deviations = {c["id"] for c in cases if c.get("deviation")}
            failures = set(report["failingCases"] or [])
            if len(ids) != len(cases) or len(ids) != report["total"] or len(deviations) != report["deviations"] or len(failures) != report["mismatch"] or not failures <= ids:
                raise ValueError("socket.io report does not cover the fixed corpus")
            result["counts"] = report_counts({"total":len(ids),"match":len(ids-failures-deviations),"mismatch":len(failures-deviations),"deviations":len(deviations)})
            failed_subtests = set()
            for line in log_path.read_text(errors="replace").splitlines():
                try:
                    event=json.loads(line)
                except json.JSONDecodeError:
                    continue
                test=event.get("Test","")
                if event.get("Action")=="fail" and test.startswith("TestParity/"):
                    failed_subtests.add(test.removeprefix("TestParity/"))
            deviation_only_exit = bool(failures) and failures <= deviations and failed_subtests == failures
        else:
            result["counts"] = report_counts(report)
        result["upstream"] = report.get("upstreamPackage", report.get("upstreamVersion", report.get("upstream", "")))
        result["status"] = ("error" if result["counts"]["errors"] else
                            "differences" if result["counts"]["mismatch"] else
                            "error" if exit_code and not deviation_only_exit else "matched")
        # A nonzero test exit is never cleared merely because a report exists.
        if exit_code and not deviation_only_exit and result["status"] == "matched":
            result["status"] = "error"
    except Exception as exc:
        result["reason"] = str(exc)
    finally:
        restore(saved)
    result["finishedAt"] = dt.datetime.now(dt.timezone.utc).isoformat()
    (output_dir / "verification.json").write_text(json.dumps(result, indent=2) + "\n")
    print(f"{name}: {result['status']} {result.get('counts', result.get('reason',''))}", flush=True)
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--runtime", choices=RUNTIMES, required=True)
    p.add_argument("--shard", type=int, default=0)
    p.add_argument("--shards", type=int, default=1)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--only", help="exact harness id, e.g. chalk or express/nested/qs")
    p.add_argument("--list", action="store_true")
    args = p.parse_args()
    if not 0 <= args.shard < args.shards:
        p.error("invalid shard")
    tasks = [task for task in discover(ROOT) if task[1] == args.runtime]
    if args.only:
        tasks = [task for task in tasks if task[0] == args.only]
    tasks = tasks[args.shard::args.shards]
    if args.list:
        print("\n".join(task[0] for task in tasks))
        return 0
    if not tasks:
        p.error("no matching harnesses")
    local = sources(ROOT)
    results = [execute(ROOT, task, args.output.resolve(), local, os.environ) for task in tasks]
    summary = os.getenv("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write("### Live upstream vs local Go comparisons\n\n")
            f.write("| Harness | Status | Match | Mismatch | Deviations |\n|---|---|---:|---:|---:|\n")
            for item in results:
                counts = item.get("counts", {})
                f.write(f"| {item['harness']} | {item['status']} | {counts.get('match','—')} | "
                        f"{counts.get('mismatch','—')} | {counts.get('deviations','—')} |\n")
    return int(any(item["status"] != "matched" for item in results))


if __name__ == "__main__":
    sys.exit(main())
