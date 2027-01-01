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
        p=root/"parity"/id
        history=json.loads((p/"parity.json").read_text())
        module="github.com/malcolmston/"+id
        if (p/"go.mod").is_file():
            gomod=(p/"go.mod").read_text()
            module=re.search(r"github\.com/malcolmston/"+re.escape(id)+r"(?=\s)",gomod).group()
        rows[id]={"gitSha":tree[2],"oracleTree":oracle[2],"upstream":str(history["upstream"]),
                  "goModule":module,"cases":0}
    created=dt.datetime.fromisoformat(s["createdAt"].replace("Z","+00:00"))
    s["expiresAt"]=(created+dt.timedelta(days=30)).isoformat()
    s["verified"]=rows
    entries[s["runtime"]]=s
registry.write_text(json.dumps(list(entries.values()),indent=2)+"\n")
print("registered",sum(len(s["verified"]) for s in entries.values()),"snapshot runners")
