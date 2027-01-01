"""Run identical TOML inputs against pinned Python tomllib and Go Parse."""
import json, pathlib, subprocess, sys, tomllib
from collections import defaultdict
ROOT = pathlib.Path(__file__).resolve().parents[1]
PIN = "3.12.16"
assert ".".join(map(str, sys.version_info[:3])) == PIN, f"Use Python {PIN}"
cases=[]
def case(group, name, text, deviation=None):
    c=dict(id=f"{group}-{name}",group=group,fn="tomllib.loads",upstreamFn="tomllib.loads",goFn="Parse",input=text)
    if deviation: c["deviation"]=deviation
    cases.append(c)
for i,v in enumerate(["0","1","-42","+10","1_000_000","0xDEAD_BEEF","0o755","0b1101","9223372036854775807","-9223372036854775808","0.0","3.14159","-0.01","1e6","-2.5E-3","1_000.5_0","true","false"]):
    case("scalar",str(i),f"value = {v}")
for i,v in enumerate(['""','"Hello"','"line\\nnext"','"quote\\\"here"','"\\u0041"','"\\U0001F600"',"'raw\\path'","'a # b'",'"café"','"a # b"']):
    case("string",str(i),f"value = {v} # comment")
for i,v in enumerate(["[]","[1, 2, 3]","[1,]","[1,true,\"s\"]","[[1,2], [3]]","{}","{foo = 1, bar = true}","{a.b=1,a.c=2}","[{x=1},{x=2}]","[{},[],false]"]):
    case("collection",str(i),f"v = {v}")
for i,doc in enumerate([""," # comment","title='Example'\n[owner]\nname='Ada'","a.b.c=2\na.b.d=3","[a.b]\nx=1\n[a]\ny=2","[a]\nx=1\n[b]\ny=2","'x.y' = 42\nfoo.\"bar baz\"=1","[a.'b.c']\nx=true","[a]\na.b=1\na.c=2","a=1\r\nb=true\r\n"]):
    case("table",str(i),doc)
for i,doc in enumerate(["x=01","x=+01","x=1__2","x=1_","x=0x","x=1.","x=.5","x=1e","x=TRUE","x=[1,,2]","x=[1 2]","x={a=1,}","x={a=1,a=2}","x='unterminated","x=\"bad\\q\"","x=1\nx=2","[a]\nx=1\n[a]\ny=2","a=1\n[a]","a={b=1}\na.c=2","x=\"\\uD800\"","x=1 garbage","=1","x. = 2","x=0b2","x=0o8","a={b={c=1},b.d=2}","\u00a0x=1","x=1\u00a0","x=\"\\U00110000\""]):
    case("invalid",str(i),doc)
# Unsupported constructs are intentionally rejected; normalize Python values so
# they can be serialized, but never count those cases as compatible.
for i,(doc,reason) in enumerate([
    ("when = 2026-12-31","Dates and times are outside the initial scalar subset."),
    ("v = '''multi\nline'''","Multiline strings are not supported."),
    ("v = [1,\n2]","Multiline arrays are not supported."),
    ("[[product]]\nname='one'","Array-of-table declarations are not supported."),
    ("v = 9223372036854775808","Integer values outside signed 64-bit range are rejected."),
]):
    case("unsupported",str(i),doc,reason)
def upstream(c):
    try: return {"ok":True,"value":tomllib.loads(c["input"])}
    except tomllib.TOMLDecodeError: return {"ok":False}
proc=subprocess.run(["go","run","-buildvcs=false","./cmd/parity"],cwd=ROOT,input=json.dumps(cases),capture_output=True,text=True,check=True)
go=json.loads(proc.stdout)
assert len(go)==len(cases)
groups=defaultdict(lambda:dict(cases=0,match=0,mismatch=0,deviations=0))
total=dict(cases=0,match=0,mismatch=0,deviations=0)
results=[]
for c,got in zip(cases,go):
    want=upstream(c)
    if got==want: status="match"
    elif c.get("deviation") and got=={"ok":False} and want["ok"]: status="deviation"
    else:
        status="mismatch"
        print("UNEXPECTED",c["id"],repr(c["input"]),got,want)
    key="deviations" if status=="deviation" else status
    for counter in (groups[c["group"]],total):counter["cases"]+=1;counter[key]+=1
    results.append(dict(id=c["id"],status=status))
report=dict(library="toml",upstream="Python tomllib "+PIN,upstreamEcosystem="python",goModule="github.com/malcolmston/go/toml",**total,parityPercent=round(100*total["match"]/(total["match"]+total["mismatch"]),2),groups=dict(groups),caseResults=results,mismatches=[r["id"] for r in results if r["status"]=="mismatch"],deviationCases=[r["id"] for r in results if r["status"]=="deviation"])
for name,obj in [("cases.json",cases),("parity.json",report)]:
    (ROOT/"parity"/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n")
ids=", ".join("`"+r["id"]+"`" for r in results)
(ROOT/"parity"/"COVERAGE.md").write_text("# toml — parity coverage\n\n- **Upstream oracle:** Python "+PIN+" tomllib, TOML 1.0.\n- **Go port:** `github.com/malcolmston/go/toml` (working tree).\n- **Reproduce:** `GOWORK=off python parity/run.py`.\n\nThe initial corpus compares parsed values and acceptance/rejection, not exact error text or full conformance. See [API-DEVIATIONS.md](../API-DEVIATIONS.md).\n\n| Upstream symbol | Go symbol | Status | Cases |\n| --- | --- | --- | --- |\n| `tomllib.loads` | `Parse` | differs | "+ids+" |\n")
print(total)
sys.exit(bool(total["mismatch"]))
