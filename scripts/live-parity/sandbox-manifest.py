#!/usr/bin/env python3
"""Validate operator-provisioned snapshot metadata against this deployment's pins."""
import datetime as dt
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[2]
dest = root / "live-parity-artifacts"
dest.mkdir(exist_ok=True)
registry = root / "data/live-parity-snapshots.json"
entries = json.loads(registry.read_text()) if registry.exists() else []
runners = {}
for s in entries:
    if dt.datetime.fromisoformat(s["expiresAt"].replace("Z", "+00:00")) <= dt.datetime.now(dt.timezone.utc):
        continue
    for id, record in s["verified"].items():
        row = subprocess.check_output(["git","ls-tree","HEAD",id],cwd=root,text=True).split()
        if len(row) != 4 or row[0] != "160000" or row[2] != record["gitSha"]:
            continue
        # A changed root oracle invalidates its snapshot even if the port pin is unchanged.
        oracle = subprocess.check_output(["git","ls-tree","HEAD","parity/"+id],cwd=root,text=True).split()
        if len(oracle) != 4 or oracle[2] != record["oracleTree"]:
            continue
        runners[id] = dict(id=id,group="sandbox",language=s["runtime"],sourceCommit=s["sourceCommit"],
                           snapshotId=s["snapshotId"],expiresAt=s["expiresAt"],**{k:v for k,v in record.items() if k!="oracleTree"})
(dest/"sandbox-manifest.json").write_text(json.dumps(runners,indent=2)+"\n")
print("verified snapshot runners:",len(runners))
