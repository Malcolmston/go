"""Run pinned upstream and Go subprocesses over identical JSON-lines cases."""
import json, math, os, subprocess, sys, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
LIB=ROOT.name
UPSTREAM={'scipy':'scipy@1.17.0','sklearn':'scikit-learn@1.8.0','turf':'@turf/turf@7.5.1'}[LIB]
ECOSYSTEM='node' if LIB=='turf' else 'python'
def equal(x,y):
    if isinstance(x,bool) or isinstance(y,bool):return type(x)==type(y) and x==y
    if isinstance(x,(int,float)) and isinstance(y,(int,float)):
        return math.isclose(x,y,rel_tol=1e-9,abs_tol=1e-10)
    if isinstance(x,list) and isinstance(y,list):return len(x)==len(y) and all(equal(a,b) for a,b in zip(x,y))
    if isinstance(x,dict) and isinstance(y,dict):return x.keys()==y.keys() and all(equal(x[k],y[k]) for k in x)
    return type(x)==type(y) and x==y
def outcomes_match(go,original):
    return go['ok']==original['ok'] and (not go['ok'] or equal(go['value'],original['value']))
def run(command, data):
    proc=subprocess.run(command,input=data,text=True,capture_output=True,cwd=ROOT,check=True,timeout=90)
    if proc.stderr: print(proc.stderr,file=sys.stderr,end='')
    return [json.loads(l) for l in proc.stdout.splitlines() if l]
def fresh_count():return {'cases':0,'match':0,'mismatch':0,'deviations':0}
def main():
    cases=json.loads((ROOT/'parity/cases.json').read_text())
    ids=[c['id'] for c in cases]
    if len(set(ids))!=len(ids):raise RuntimeError('duplicate case identifiers')
    data=''.join(json.dumps(c)+'\n' for c in cases)
    with tempfile.TemporaryDirectory() as td:
        binary=str(Path(td)/('parity.exe' if os.name=='nt' else 'parity'))
        subprocess.run(['go','build','-buildvcs=false','-o',binary,'./cmd/parity'],cwd=ROOT,check=True)
        go=run([binary],data)
        upstream=run(['node','parity/oracle.mjs'] if ECOSYSTEM=='node' else [sys.executable,'parity/oracle.py'],data)
    if [g['id'] for g in go]!=ids or [u['id'] for u in upstream]!=ids:raise RuntimeError('runner omitted or reordered cases')
    report={'library':LIB,'upstream':UPSTREAM,'upstreamEcosystem':ECOSYSTEM,'goModule':f'github.com/malcolmston/go/{LIB}',**fresh_count(),'parityPercent':0,'groups':{},'caseResults':[],'mismatches':[],'deviationCases':[]}
    detail=[]
    for c,g,u in zip(cases,go,upstream):
        match=outcomes_match(g,u)
        status='match' if match else 'deviation' if c.get('deviation') else 'mismatch'
        group=report['groups'].setdefault(c['group'],fresh_count())
        key='deviations' if status=='deviation' else status
        for count in [report,group]:
            count['cases']+=1;count[key]+=1
        report['caseResults'].append({'id':c['id'],'status':status})
        if status=='mismatch':
            report['mismatches'].append({'id':c['id'],'go':g,'upstream':u})
            print('MISMATCH',c['id'],g,u,file=sys.stderr)
        elif status=='deviation':report['deviationCases'].append(c['id'])
        detail.append({'id':c['id'],'status':status,'go':g,'upstream':u,'reason':c.get('deviation')})
    compared=report['match']+report['mismatch']
    report['parityPercent']=round(100*report['match']/compared,2) if compared else 0
    (ROOT/'parity/parity.json').write_text(json.dumps(report,indent=2)+'\n')
    (ROOT/'parity/results.json').write_text(json.dumps(detail,indent=2)+'\n')
    print(LIB, {k:report[k] for k in ['cases','match','mismatch','deviations','parityPercent']})
    return bool(report['mismatch'])
if __name__=='__main__':raise SystemExit(main())
