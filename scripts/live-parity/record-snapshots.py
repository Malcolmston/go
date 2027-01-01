#!/usr/bin/env python3
"""Record only verified snapshot coverage and immutable source identities."""
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
root=Path(__file__).resolve().parents[2]
registry=root/"data/live-parity-snapshots.json"
entries={x["runtime"]:x for x in json.loads(registry.read_text())} if registry.exists() else {}
for file in sorted((root/"live-parity-artifacts").glob("sandbox-*.json")):
    if file.name=="sandbox-manifest.json":continue
    s=json.loads(file.read_text())
    if not s.get("verified"):continue
    rows={}
    for id in s["verified"]:
        tree=subprocess.check_output(["git","ls-tree",s["sourceCommit"],id],cwd=root,text=True).split()
        oracle=subprocess.check_output(["git","ls-tree",s["sourceCommit"],"parity/"+id],cwd=root,text=True).split()
        report_path="parity/"+id+"/parity.json"
        history=json.loads(subprocess.check_output(["git","show",s["sourceCommit"]+":"+report_path],cwd=root,text=True))
        slug="socketio" if id=="socket.io" else id
        module="goported.com/"+slug if str(history.get("goModule","")).startswith("goported.com/") else "github.com/malcolmston/"+slug
        oracle_mod=subprocess.run(["git","show",s["sourceCommit"]+":parity/"+id+"/go.mod"],cwd=root,text=True,capture_output=True)
        if oracle_mod.returncode==0:
            matches=re.findall(r"(?:github\.com/malcolmston/|goported\.com/)"+re.escape(slug)+r"(?=\s)",oracle_mod.stdout)
            if not matches:raise ValueError("unexpected Go module for "+id)
            module=matches[0]
        rows[id]={"gitSha":tree[2],"oracleTree":oracle[2],"upstream":str(history["upstream"]),
                  "goModule":module,"cases":0}
    created=dt.datetime.fromisoformat(s["createdAt"].replace("Z","+00:00"))
    s["expiresAt"]=(created+dt.timedelta(days=30)).isoformat()
    s["verified"]=rows
    entries[s["runtime"]]=s
registry.write_text(json.dumps(list(entries.values()),indent=2)+"\n")
print("registered",sum(len(s["verified"]) for s in entries.values()),"snapshot runners")
