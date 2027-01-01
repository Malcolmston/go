#!/usr/bin/env python3
"""Execute one pinned root parity harness, using a warmed language snapshot."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import sys
import subprocess
import datetime as dt

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("orchestrator", ROOT / "scripts/run-live-parity.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

STANDALONE = {"networkx","scipy","sklearn","toml"}

def standalone(id, warm, output, env):
    directory=ROOT/id
    report=directory/"parity/parity.json"
    output=output/id
    output.mkdir(parents=True,exist_ok=True)
    log=output/"run.log"
    venv=directory/"parity/.venv"
    saved=mod.save([report])
    try:
        report.unlink(missing_ok=True)
        with log.open("wb") as f:
            if warm:
                mod.checked(["python3","-m","venv",str(venv)],directory,env,f)
                req=directory/"parity/requirements.txt"
                if req.is_file():mod.checked([str(venv/"bin/python"),"-m","pip","install","-r",str(req)],directory,env,f)
            env.update(PATH=str(venv/"bin")+os.pathsep+env["PATH"],GOWORK="off",PARITY_LIVE="1",PARITY_REPORT="1")
            cmd=["go","test","-json","-count=1","-run","^TestParityLive$","."] if id=="networkx" else [str(venv/"bin/python"),"parity/run.py"]
            code=mod.run(cmd,directory,env,f,120)
        if id=="networkx" and not mod.top_level_test_completed(log,"TestParityLive"):return 1
        raw=json.loads(report.read_text())
        counts=mod.report_counts(raw)
        if counts["errors"] or (code and not counts["mismatch"]):return 1
        name=next((m for m,p in mod.sources(ROOT).items() if p == directory.resolve()), None)
        if not name:raise RuntimeError("pinned Go module not found")
        result=dict(harness=id,runtime="python",sourceCommit=mod.git_head(ROOT),goSourceCommits={name:mod.git_head(directory)},
                    counts=counts,status="differences" if counts["mismatch"] else "matched")
        (output/"verification.json").write_text(json.dumps(result))
        (output/"parity.json").write_text(json.dumps(raw))
        print(id,result["status"],counts,flush=True)
        return 0
    finally:
        mod.restore(saved)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("runtime", choices=mod.RUNTIMES)
    parser.add_argument("library")
    parser.add_argument("--warm", action="store_true")
    args = parser.parse_args()
    tasks = [t for t in mod.discover(ROOT) if t == (args.library, args.runtime, False) and "/" not in t[0]]
    output = Path("/tmp/live-parity-output")
    env = dict(os.environ, GOTOOLCHAIN="auto")
    if args.runtime=="java" and args.library=="quartz":
        env["MAVEN_OPTS"]="-Dmaven.compiler.source=17 -Dmaven.compiler.target=17"
    if not args.warm:
        # Go's automatic toolchain downloader performs network verification
        # even with a cached toolchain. Select the already verified binary
        # directly when the snapshot warmed a newer toolchain.
        cache=subprocess.check_output(["go","env","GOMODCACHE"],cwd="/tmp",env=dict(env,GOTOOLCHAIN="local"),text=True).strip()
        bins=sorted(Path(cache).glob("golang.org/toolchain@v0.0.1-go*/bin/go"))
        if bins:
            env.update(GOTOOLCHAIN="local",PATH=str(bins[-1].parent)+os.pathsep+env["PATH"])
        env.update(GOPROXY="off", GOSUMDB="off", npm_config_offline="true", PIP_NO_INDEX="1", CARGO_NET_OFFLINE="true")
    if args.runtime=="python" and args.library in STANDALONE:
        return standalone(args.library,args.warm,output,env)
    if len(tasks)!=1:parser.error("unknown top-level harness")
    result = mod.execute(ROOT, tasks[0], output, mod.sources(ROOT), env, prepared=not args.warm)
    # Infrastructure failures are not measured parity.
    if result["status"] not in ("matched", "differences") or result.get("counts", {}).get("errors"):
        return 1
    return 0
if __name__ == "__main__":
    sys.exit(main())
