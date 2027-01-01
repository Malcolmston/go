#!/usr/bin/env python3
"""Compile the small checked-in D3 differential corpus against its gitlink."""
import hashlib,json,os,shutil,tarfile,tempfile
from pathlib import Path
from prepare import ROOT,DEST,SHIM,cmd,pin,MAX_ARCHIVE,MAX_RAW
src=ROOT/'parity/d3'
sha=pin('d3')
if cmd(['git','rev-parse','HEAD'],ROOT/'d3')!=sha:raise RuntimeError('D3 Git pin mismatch')
group='node5'
archive=DEST/group/'d3.tar.gz'
archive.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='live-parity-d3-') as t:
 stage=Path(t);p=stage/'parity';p.mkdir()
 for f in ('oracle.mjs','cases.json','package.json','package-lock.json'):shutil.copy2(src/f,p/f)
 env=dict(os.environ,GOWORK='off',CGO_ENABLED='0',GOOS='linux',GOARCH='amd64')
 cmd(['go','build','-trimpath','-ldflags=-s -w','-o',str(stage/'port'),'./cmd/parity'],src,env)
 cmd(['npm','ci','--ignore-scripts','--no-audit','--no-fund'],p)
 (stage/'go').write_text(SHIM);(stage/'go').chmod(0o755)
 files=[f for f in stage.rglob('*') if f.is_file() and not f.is_symlink() and '.bin' not in f.parts]
 raw=sum(f.stat().st_size for f in files)
 if raw>MAX_RAW or any(f.suffix=='.node' for f in files):raise RuntimeError('unsupported installer output')
 with tarfile.open(archive,'w:gz',compresslevel=6,format=tarfile.PAX_FORMAT) as out:
  for f in sorted(files):out.add(f,arcname=str(f.relative_to(stage)),recursive=False)
 if archive.stat().st_size>MAX_ARCHIVE:raise RuntimeError('archive limit')
 m=DEST/'manifest.json';manifest=json.loads(m.read_text())
 if manifest['target']!='linux-amd64':raise ValueError('wrong manifest target')
 manifest['runners']['d3']=dict(id='d3',group=group,upstream='d3@7.9.0',goModule='github.com/malcolmston/d3',gitSha=sha,
 cases=len(json.loads((p/'cases.json').read_text())),entry='oracle.mjs',archiveBytes=archive.stat().st_size,rawBytes=raw,sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),target='linux-amd64')
 m.write_text(json.dumps(manifest,indent=2)+'\n')
print('Prepared D3:',len(manifest['runners']),'regular runners')
