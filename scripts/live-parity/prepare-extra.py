#!/usr/bin/env python3
"""Prepare earlier standalone ports with live Go test or Node script adapters."""
import argparse, concurrent.futures, hashlib, json, os, pathlib, re, shutil, subprocess, tarfile, tempfile
from prepare import ROOT, DEST, SHIM, cmd, pin, MAX_ARCHIVE, MAX_RAW
P=pathlib.Path
# Fixed, reviewed dispatch. The existing comparison is retained for each port.
CONFIG={
 'decimal':('script','parity.cjs','parity/parity.json','parity'),
 'docx':('script','parity.cjs','parity/parity.json','parity'),
 'exceljs':('script','parity.cjs','parity/parity.json','parity'),
 'jsonpatch':('script','parity.cjs','parity/parity.json','parity'),
 'xmlparser':('script','compare.mjs','parity.json','parity'),
 'turf':('script','live-run.mjs','parity/parity.json','parity'),
 'graphql':('test','TestParityLive','parity/parity.json','parity'),
 'jsonata':('test','TestParityLive','parity/parity.json','parity'),
 'commander':('test','TestParityLive','parity.json','parity'),
 'zod':('test','TestUpstreamParity','parity.json','.'),
}
def pack(m,target):
 kind,entry,report,dep=CONFIG[m];src=ROOT/m;sha=pin(m)
 if cmd(['git','rev-parse','HEAD'],src)!=sha:raise ValueError('wrong submodule pin')
 baseline=json.loads((ROOT/'parity'/m/'parity.json').read_text())
 group='node5';archive=DEST/group/(m+'.tar.gz');archive.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='live-parity-extra-') as t:
  stage=P(t);d=stage/'parity';d.mkdir()
  # These three live test adapters assert the fresh upstream output against
  # a pinned drift-check fixture before comparing against Go. That fixture is
  # upstream data only, never a prior parity verdict.
  if m in ("graphql","jsonata","commander"):
   shutil.copy2(src/"parity/upstream.json",d/"upstream.json")
  # Never package historical parity verdicts.
  for f in (src/'parity').iterdir():
   if f.is_file() and (f.suffix in ('.mjs','.js','.cjs') or f.name in ('cases.json','package.json','package-lock.json')):
    shutil.copy2(f,d/f.name)
  if dep=='.':
   for name in ('package.json','package-lock.json'):shutil.copy2(src/name,stage/name)
  env=dict(os.environ,GOWORK='off',CGO_ENABLED='0',GOOS=target.split('-')[0],GOARCH=target.split('-')[1])
  if kind=='test':
   cmd(['go','test','-c','-trimpath','-ldflags=-s -w','-o',str(stage/'harness'),'.'],src,env)
  else:
   cmd(['go','build','-trimpath','-ldflags=-s -w','-o',str(stage/'port'),'./cmd/parity'],src,env)
   (stage/'go').write_text(SHIM);(stage/'go').chmod(0o755)
  if m=='turf':shutil.copy2(ROOT/'scripts/live-parity/turf-run.mjs',d/'live-run.mjs')
  cmd(['npm','ci','--ignore-scripts','--no-audit','--no-fund'],stage/dep)
  files=[f for f in stage.rglob('*') if f.is_file() and not f.is_symlink() and '.bin' not in f.parts]
  if any(f.suffix=='.node' for f in files):raise ValueError('native npm package needs Linux adapter')
  raw=sum(f.stat().st_size for f in files)
  if raw>MAX_RAW:raise ValueError('raw size limit')
  with tarfile.open(archive,'w:gz',compresslevel=6,format=tarfile.PAX_FORMAT) as out:
   for f in sorted(files):out.add(f,arcname=str(f.relative_to(stage)),recursive=False)
  if archive.stat().st_size>MAX_ARCHIVE:archive.unlink();raise ValueError('archive limit')
 return dict(id=m,group=group,upstream=baseline['upstream'],goModule=baseline['goModule'],gitSha=sha,cases=baseline['cases'],entry=entry,
             kind=kind,report=report,aggregate=m in ("zod","commander","xmlparser","jsonpatch"),archiveBytes=archive.stat().st_size,rawBytes=raw,sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),mode='live',target=target)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('ids',nargs='*');ap.add_argument('--target',default='linux-amd64');args=ap.parse_args()
 path=DEST/'manifest.json';manifest=json.loads(path.read_text());assert manifest['target']==args.target
 ids=args.ids or list(CONFIG);failed=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  futures={pool.submit(pack,m,args.target):m for m in ids}
  for f in concurrent.futures.as_completed(futures):
   m=futures[f]
   try:r=f.result();manifest['runners'][m]=r;print('PREPARED',m,r['archiveBytes'],r['cases'],flush=True)
   except Exception as e:manifest['runners'].pop(m,None);failed.append(m);print('FAILED',m,str(e),flush=True)
 path.write_text(json.dumps(manifest,indent=2)+'\n');print('READY',len(manifest['runners']),'FAILED',len(failed))
 if failed:raise SystemExit(1)
if __name__=='__main__':main()
