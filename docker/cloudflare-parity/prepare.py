"""Build-time only: warm and verify fixed, previously verified parity harnesses.

Inputs are the pinned source manifest, not a user request. No runtime
credentials, command strings, or public endpoints are present in the image.
"""
import json, os, re, shutil, subprocess, sys
from pathlib import Path

manifest = json.loads(Path('/opt/ported-manifest.json').read_text())
runtime = manifest['runtime']
commit = manifest['sourceCommit']
expected = manifest['verified']
root = Path('/opt/goported')
out = Path('/tmp/live-parity-output')
env = {**os.environ, 'GIT_TERMINAL_PROMPT':'0', 'GOWORK':'off'}
if runtime not in {'node','python','java','ruby','elixir','rust','c'} or not re.fullmatch(r'[0-9a-f]{40}',commit):
    raise SystemExit('Invalid pinned runtime')
if not expected or any(not re.fullmatch(r'[a-z0-9][a-z0-9.-]*',id) for id in expected):
    raise SystemExit('Invalid fixed harness list')
def run(args, cwd=None, **kw):
    return subprocess.run(args,cwd=cwd,env=env,check=True,**kw)
def git(*args,cwd=root):
    return run(['git',*args],cwd=cwd,capture_output=True,text=True).stdout.strip()
offline = sys.argv[1:] == ['--offline']
if not offline:
    run(['git','clone','--no-checkout','--depth','1','https://github.com/Malcolmston/go.git',str(root)])
    run(['git','fetch','--depth','1','origin',commit],cwd=root)
    run(['git','checkout','--detach',commit],cwd=root)
    # The historical parent still contains the original gitlinks. Their exact
    # source commits are now reachable from the consolidated repository history.
    # Fetch those commits from a single trusted origin, not old package repos.
    for id, entry in expected.items():
        sha = entry['gitSha']
        if not re.fullmatch(r'[0-9a-f]{40}', sha):
            raise SystemExit('Invalid Go source pin '+id)
        row = git('ls-tree', 'HEAD', '--', id)
        if row != '160000 commit '+sha+'\t'+id:
            raise SystemExit('Historical gitlink does not match manifest '+id)
        child = root/id
        child.mkdir(exist_ok=True)
        run(['git','init','--quiet'],cwd=child)
        run(['git','fetch','--depth','1','--no-tags',
             'https://github.com/Malcolmston/go.git',sha],cwd=child)
        run(['git','checkout','--detach',sha],cwd=child)
    # Never recursively initialize the cyclic submodule graph.
    # Tooling belongs to the image build revision; oracle and Go source remain
    # pinned to the manifest revision. Neither parity corpus nor Go code is overlaid.
    driver=root/'scripts/live-parity/sandbox_driver.py'
    driver.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile('/opt/parity-tools/sandbox_driver.py', driver)
    shutil.copyfile('/opt/parity-tools/run-live-parity.py', root/'scripts/run-live-parity.py')
if git('rev-parse','HEAD') != commit: raise SystemExit('Parent source pin mismatch')
for id, entry in expected.items():
    child=root/id
    if git('rev-parse','HEAD',cwd=child) != entry['gitSha']: raise SystemExit('Go source pin mismatch '+id)
    # The manifest records the parent repo's parity/<id> tree, not a
    # similarly named directory in the port's submodule.
    if git('rev-parse','HEAD:parity/'+id,cwd=root) != entry['oracleTree']: raise SystemExit('Oracle tree pin mismatch '+id)
    # Re-run and independently check the generated evidence; never load an old verdict.
    if (out/id).exists(): shutil.rmtree(out/id)
    args=['python3','scripts/live-parity/sandbox_driver.py',runtime,id]
    if not offline: args.append('--warm')
    run(args,cwd=root,timeout=240)
    evidence=out/id/'verification.json'
    if not evidence.is_file() or evidence.stat().st_size > 128*1024: raise SystemExit('Missing verification '+id)
    report=json.loads(evidence.read_text())
    counts=report.get('counts',{})
    if report.get('harness') != id or report.get('runtime') != runtime or report.get('sourceCommit') != commit or report.get('goSourceCommits',{}).get(entry['goModule']) != entry['gitSha'] or report.get('status') not in {'matched','differences'}:
        raise SystemExit('Run identity mismatch '+id)
    if not all(type(counts.get(k)) is int and counts[k]>=0 for k in ('total','match','mismatch','deviations','errors')) or counts['errors'] or not counts['total'] or counts['match']+counts['mismatch']+counts['deviations'] != counts['total'] or not counts['match']+counts['mismatch']:
        raise SystemExit('Incomplete comparison '+id)
    log=out/id/'run.log'
    if not log.is_file() or log.stat().st_size>16*1024*1024:
        raise SystemExit('Missing or oversized log '+id)
    if re.search(r'upstream runner:|go runner:|reply id mismatch:|runner closed its output|broken pipe|ModuleNotFoundError:|cannot load such file --',log.read_text(errors='replace'),re.I):
        raise SystemExit('Comparison subprocess failure '+id)
    print(('OFFLINE' if offline else 'WARM'),runtime,id,flush=True)
if out.exists(): shutil.rmtree(out)
print('VERIFIED',runtime,len(expected),'offline' if offline else 'warm',flush=True)
