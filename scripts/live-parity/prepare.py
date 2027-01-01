#!/usr/bin/env python3
"""Package trusted live parity runners. Never load a recorded verdict as a result."""
import argparse, concurrent.futures, hashlib, json, os, pathlib, re, shlex, shutil, subprocess, tarfile, tempfile
P=pathlib.Path
ROOT=P(__file__).resolve().parents[2]
DEST=ROOT/'live-parity-artifacts'
MAX_ARCHIVE=45*1024*1024
MAX_RAW=100*1024*1024
SHIM="""#!/usr/bin/env node
// Only the two fixed commands used by the checked-in parity adapters are allowed.
const fs=require('node:fs');const cp=require('node:child_process');const args=process.argv.slice(2);
const b=process.env.LIVE_PARITY_GO_BINARY;
if(args[1]==='-buildvcs=false')args.splice(1,1);
if(!b)process.exit(125);
if(args.join(' ')==='run ./cmd/parity'){
  const r=cp.spawnSync(b,[],{stdio:'inherit'});process.exit(r.status??125);
}
if(args.length===4&&args[0]==='build'&&args[1]==='-o'&&args[3]==='./cmd/parity'){
  const path=require('node:path');const d=path.resolve(args[2]);
  if(!d.startsWith(path.resolve(process.env.TMPDIR)+path.sep))process.exit(125);
  fs.copyFileSync(b,d);fs.chmodSync(d,0o700);process.exit(0);
}
console.error('unsupported parity adapter command');process.exit(125);
"""
def cmd(args,cwd,env=None):
 r=subprocess.run(args,cwd=cwd,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 if r.returncode:raise RuntimeError('command failed: '+str(args[:2])+'\n'+r.stdout[-1600:])
 return r.stdout.strip()
def entries():
 data=json.loads((ROOT/'data/port-expansion.json').read_text())['integrated']
 return {x['id']:dict(x,group='node'+str(i//10)) for i,x in enumerate(data)}
def pin(m):
 row=cmd(['git','ls-tree','HEAD',m],ROOT)
 mode,kind,sha,slug=row.split()
 if slug!=m:raise ValueError('missing source '+m)
 if mode=='160000':return sha
 if mode=='040000':
  if cmd(['git','status','--porcelain','--untracked-files=no','--',m],ROOT):raise ValueError('uncommitted source '+m)
  return cmd(['git','rev-parse','HEAD'],ROOT)
 raise ValueError('not a pinned module '+m)
def pack(m,entry,target,init):
 group=entry['group']; src=ROOT/m; sha=pin(m)
 if init and not (src/'go.mod').exists():
  # Top-level only. Never recurse into the library's shared UI vendor link.
  cmd(['git','submodule','update','--init','--depth','1','--',m],ROOT)
 if not (src/'go.mod').exists() or cmd(['git','rev-parse','HEAD'],src)!=sha:raise RuntimeError('missing or different Git pin: '+m)
 p=src/'parity'; meta=json.loads((p/'package.json').read_text())
 invocation=shlex.split(meta['scripts']['parity'])
 if len(invocation)!=2 or invocation[0]!='node' or not re.fullmatch(r'[a-zA-Z0-9._-]+\.(?:mjs|cjs|js)',invocation[1]):raise ValueError('unsupported oracle invocation')
 archive=DEST/group/(m+'.tar.gz');archive.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='live-parity-build-') as t:
  stage=P(t); d=stage/'parity';d.mkdir()
  # Some adapters derive their report identity from the checked-out module.
  # Preserve that pinned metadata without shipping Go source or stale reports.
  shutil.copy2(src/'go.mod',stage/'go.mod')
  # Intentionally omit historical reports/expectations: the oracle must produce
  # a new parity.json when invoked, never accidentally reuse a previous result.
  for f in p.iterdir():
   if f.is_file() and (f.suffix in ('.mjs','.js','.cjs') or f.name in ('cases.json','package.json','package-lock.json')):
    shutil.copy2(f,d/f.name)
  if not (d/'package-lock.json').exists() or not (d/'cases.json').exists():raise ValueError('missing locked inputs')
  oracle_text=(d/invocation[1]).read_text()
  if not re.search(r"['\"]go['\"],\s*\[\s*['\"](?:run|build)['\"]",oracle_text):raise ValueError('oracle does not call Go runner')
  env=dict(os.environ);env.update(GOWORK='off',CGO_ENABLED='0',GOOS=target.split('-')[0],GOARCH=target.split('-')[1])
  cmd(['go','build','-trimpath','-ldflags=-s -w','-o',str(stage/'port'),'./cmd/parity'],src,env)
  cmd(['npm','ci','--ignore-scripts','--no-audit','--no-fund'],d)
  shim=stage/'go';shim.write_text(SHIM);shim.chmod(0o755)
  files=[f for f in stage.rglob('*') if f.is_file() and not f.is_symlink() and '.bin' not in f.parts]
  if any(f.suffix=='.node' for f in files):raise ValueError('native npm dependency needs a Linux build adapter')
  raw=sum(f.stat().st_size for f in files)
  if raw>MAX_RAW:raise ValueError('runner exceeds decompressed size budget')
  with tarfile.open(archive,'w:gz',compresslevel=6,format=tarfile.PAX_FORMAT) as out:
   for f in sorted(files):out.add(f,arcname=str(f.relative_to(stage)),recursive=False)
  if archive.stat().st_size>MAX_ARCHIVE:archive.unlink();raise ValueError('runner exceeds compressed size budget')
 case_doc=json.loads((p/'cases.json').read_text()); cases=case_doc.get('cases') if isinstance(case_doc,dict) else case_doc
 if not isinstance(cases,list) or not cases:raise ValueError('invalid pinned case corpus')
 identity=json.loads((ROOT/'parity'/m/'parity.json').read_text())
 meta=dict(id=m,group=group,upstream=identity['upstream'],goModule=identity['goModule'],gitSha=sha,
     cases=len(cases),entry=invocation[1],archiveBytes=archive.stat().st_size,rawBytes=raw,
     sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),mode='live',target=target)
 return meta
def main():
 ap=argparse.ArgumentParser();ap.add_argument('ids',nargs='*');ap.add_argument('--target',default='linux-amd64',choices=['linux-amd64','darwin-arm64','darwin-amd64']);ap.add_argument('--init',action='store_true');ap.add_argument('--jobs',type=int,default=4);args=ap.parse_args()
 data=entries(); ids=args.ids or list(data)
 if any(m not in data for m in ids):raise SystemExit('unsupported library in requested list')
 DEST.mkdir(exist_ok=True); manifest=DEST/'manifest.json'
 current=json.loads(manifest.read_text()) if manifest.exists() else {'schema':1,'runners':{}}
 if current.get('target')!=args.target:current={'schema':1,'target':args.target,'runners':{}}
 current['target']=args.target
 failures=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(8,args.jobs))) as e:
  futures={e.submit(pack,m,data[m],args.target,args.init):m for m in ids}
  for future in concurrent.futures.as_completed(futures):
   m=futures[future]
   try:
    r=future.result();current['runners'][m]=r;print('PREPARED',m,r['archiveBytes'],r['cases'],flush=True)
   except Exception as err:
    current['runners'].pop(m,None);failures.append(m);print('FAILED',m,str(err),flush=True)
 for g in {r['group'] for r in current['runners'].values()}:
  total=sum(r['archiveBytes'] for r in current['runners'].values() if r['group']==g)
  if total>180*1024*1024:raise SystemExit('function bundle budget exceeded '+g)
 manifest.write_text(json.dumps(current,indent=2)+'\n')
 print('READY',len(current['runners']),'FAILED',len(failures),flush=True)
 if failures:raise SystemExit(1)
if __name__=='__main__':main()
