"""Verify served bytes and a fresh, checksum-verified native Go download."""
import hashlib,json,os,pathlib,subprocess,sys,tempfile,urllib.request
stage,module,version=sys.argv[1:]
stage=pathlib.Path(stage)
escaped=''.join('!'+c.lower() if c.isupper() else c for c in version)
for ext in ('info','mod','zip'):
    url=f'https://repository.goported.com/{module}/@v/{escaped}.{ext}'
    with urllib.request.urlopen(url,timeout=120) as res:
        # A promotion is not considered deployed if it is only public read-through.
        if res.headers.get('x-goported-source') != 'published-r2':
            raise RuntimeError("Registry has not activated the promoted release")
        h=hashlib.sha256(res.read()).hexdigest()
    if h!=hashlib.sha256((stage/f'release.{ext}').read_bytes()).hexdigest():
        raise RuntimeError('Published byte checksum mismatch')
with tempfile.TemporaryDirectory() as tmp:
    env=dict(os.environ,GOENV='off',GOWORK='off',GOTOOLCHAIN='local',GOPROXY='https://repository.goported.com',GOSUMDB='sum.golang.org',GOPRIVATE='',GONOPROXY='none',GONOSUMDB='none',GOMODCACHE=tmp+'/cache')
    d=json.loads(subprocess.check_output(['go','mod','download','-json',f'{module}@{version}'],cwd=tmp,env=env))
    src=json.loads((stage/'source.json').read_text())
    if d.get('Error') or d.get('Sum')!=src['sum'] or d.get('GoModSum')!=src['goModSum']:
        raise RuntimeError('Go checksum mismatch')
print('Native download plus first-party bytes verified')
