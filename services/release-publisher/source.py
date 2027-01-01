"""Only fetch a reviewed GoPorted repository and an exact tagged main-line commit."""
import json, os, pathlib, re, subprocess, sys

MODULE = re.compile(r"goported\.com/([a-z0-9][a-z0-9_-]{0,62})(?:/v([2-9]|[1-9][0-9]+))?\Z")
VERSION = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?\Z")
COMMIT = re.compile(r"[a-f0-9]{40}\Z")

def validate(module, version, commit):
    m, v = MODULE.fullmatch(module), VERSION.fullmatch(version)
    if not m or not v or not COMMIT.fullmatch(commit) or len(version)>128:
        raise ValueError("Invalid canonical module, version or commit")
    if any(re.fullmatch(r"0[0-9]+", x) for x in (v.group(4) or "").split(".")):
        raise ValueError("Invalid prerelease")
    if (m.group(2) and m.group(2)!=v.group(1)) or (not m.group(2) and int(v.group(1))>1):
        raise ValueError("Major version does not match module path")
    return m.group(1)

def fetch(module, version, commit, dest):
    name=validate(module,version,commit)
    allow=json.loads((pathlib.Path(__file__).parent.parent/"git-edge"/"hosted-repos.json").read_text())
    if name not in allow:
        raise ValueError("Repository has not been approved for publication")
    env=dict(os.environ,GIT_CONFIG_NOSYSTEM="1",GIT_CONFIG_GLOBAL="/dev/null",GIT_TERMINAL_PROMPT="0",GIT_LFS_SKIP_SMUDGE="1")
    def git(*args,cwd=None):
        return subprocess.check_output(["git","-c","core.hooksPath=/dev/null",*args],cwd=cwd,env=env,text=True).strip()
    git("clone","--no-checkout","--single-branch","--branch","main","--no-tags",f"https://git.goported.com/{name}.git",dest)
    git("fetch","--no-tags","origin",f"refs/tags/{version}:refs/tags/{version}",cwd=dest)
    if git("rev-parse",f"refs/tags/{version}^{{commit}}",cwd=dest)!=commit:
        raise ValueError("Tag does not match approved commit")
    git("merge-base","--is-ancestor",commit,"refs/remotes/origin/main",cwd=dest)
    git("checkout","--detach",commit,cwd=dest)
    # A release must carry a license. Human approval remains necessary for
    # actual license compatibility and source review.
    filenames=git("ls-tree","--name-only",commit,cwd=dest).splitlines()
    if not any(re.fullmatch(r"(LICENSE|LICENCE|COPYING)(\.[A-Za-z0-9_-]+)?",f,re.I) for f in filenames):
        raise ValueError("No root license found")
    if "go.mod" not in filenames: raise ValueError("No root go.mod")
    print(f"Verified tag and main ancestry: {module}@{version} {commit}")
if __name__=="__main__":
    if len(sys.argv)!=5: raise SystemExit("usage: source.py MODULE VERSION COMMIT DEST")
    fetch(*sys.argv[1:])
