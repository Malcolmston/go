#!/usr/bin/env python3
"""Install one reviewed PortCI definition on the hosted main branches.

Run in the GoPorted site checkout. Inventory is the default. Changes require
--repo NAME --apply or --apply-all. Re-running with identical bytes is safe.
Use an authenticated Wrangler on PATH, e.g. run the command through
npx --yes -p node@24 -p wrangler@4.177.0 -c 'python3 services/portci/rollout.py ...'
"""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory, NamedTemporaryFile
import time

ACCOUNT = '6a99ccf4cf0cc09dd8a1a91b34bf50ae'
PUBLIC = 'https://git.goported.com/'
PRIVATE = f'https://{ACCOUNT}.artifacts.cloudflare.net/git/goported/'
BRANCH = 'refs/heads/main'
FILE = '.goported/ci.yml'
# A trusted local hook checks the negotiated *old* tip. The server's normal
# fast-forward push then atomically compares it with the actual current ref.
# This also refuses creation if a branch disappeared between fetch and push.
HOOK = """#!/bin/sh
set -eu
read -r local_ref local_id remote_ref remote_id
test "$local_id" = "$PORTCI_NEW"
test "$remote_ref" = refs/heads/main
test "$remote_id" = "$PORTCI_BASE"
if read -r extra; then exit 1; fi
exit 0
"""


class Blocked(Exception):
    """Only operator-defined messages may reach a report."""


def run(args, cwd, env, label, data=None, timeout=90):
    try:
        p = subprocess.run(args, cwd=cwd, env=env, input=data,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        raise Blocked(label + ' failed or timed out') from None
    if p.returncode:
        raise Blocked(label + ' rejected (exit ' + str(p.returncode) + ')')
    return p.stdout


def write_credential(name, wrangler, cwd):
    # Wrangler reads its already-authorized operator profile. No credentials
    # appear in command line arguments, files, Git remotes or progress output.
    env = {k: os.environ[k] for k in (
        'PATH', 'TMPDIR', 'HOME', 'XDG_CONFIG_HOME', 'LANG', 'CLOUDFLARE_API_TOKEN'
    ) if k in os.environ}
    env.update(CLOUDFLARE_ACCOUNT_ID=ACCOUNT, WRANGLER_SEND_METRICS='false',
               WRANGLER_LOG='error', WRANGLER_HIDE_BANNER='true')
    raw = run([wrangler, 'artifacts', 'repos', 'issue-token', name, '--namespace',
               'goported', '--scope', 'write', '--ttl', '60', '--json'],
              cwd, env, 'Wrangler issue-token', timeout=40)
    try:
        parsed = json.loads(raw)
        scoped = parsed.get('result', parsed)
        token = scoped.get('plaintext') or scoped.get('token')
        if isinstance(token, str) and re.fullmatch(r'[!-~]{10,4096}', token):
            return token
    except (ValueError, AttributeError):
        pass
    raise Blocked('Wrangler did not return a scoped token')


def report_state(dirpath, name, content, apply, wrangler, result):
    public = PUBLIC + name + '.git'
    private = PRIVATE + name + '.git'
    git_env = {k: os.environ[k] for k in ('PATH', 'TMPDIR', 'LANG') if k in os.environ}
    git_env.update(HOME=str(dirpath), GIT_CONFIG_GLOBAL='/dev/null',
                   GIT_CONFIG_NOSYSTEM='1', GIT_TERMINAL_PROMPT='0',
                   GIT_ALLOW_PROTOCOL='https', GIT_LFS_SKIP_SMUDGE='1')

    def git(*args, data=None, extra=None, hooks='/dev/null', timeout=90):
        env = {**git_env, **(extra or {})}
        return run(['git', '-c', 'core.hooksPath=' + str(hooks),
                    '-c', 'credential.helper=', '-c', 'http.followRedirects=false',
                    '-c', 'fetch.recurseSubmodules=false', '-c', 'push.recurseSubmodules=no',
                    *args], dirpath, env, 'git ' + args[0], data, timeout)

    def sha(*args, **kwargs):
        value = git(*args, **kwargs).strip()
        if not re.fullmatch(rb'[a-f0-9]{40}', value):
            raise Blocked('Expected a single SHA1 object ID')
        return value.decode('ascii')

    def remote_tip():
        raw = git('ls-remote', '--exit-code', '--refs', public, BRANCH)
        tip, sep, ref = raw.strip().partition(b'\t')
        if sep and ref == BRANCH.encode() and re.fullmatch(rb'[a-f0-9]{40}', tip):
            return tip.decode('ascii')
        raise Blocked('Remote main branch missing or ambiguous')

    git('init', '--bare', '--object-format=sha1', '.')
    try:
        git('fetch', '--no-tags', '--depth=1', public, BRANCH)
    except Blocked:
        # Some smart Git origins do not support shallow negotiation.
        git('fetch', '--no-tags', public, BRANCH, timeout=180)
    base = result['base'] = sha('rev-parse', '--verify', 'FETCH_HEAD^{commit}')
    blob = result['blob'] = sha('hash-object', '-w', '--stdin', data=content)

    def entries(tree):
        out = {}
        for line in git('ls-tree', '-z', tree).split(b'\0'):
            if line:
                meta, path = line.split(b'\t', 1)
                out[path] = meta
        return out

    root = entries(base)
    if any(n.lower() == b'.goported' and n != b'.goported' for n in root):
        raise Blocked('Case conflict for .goported')
    expected = ('100644 blob ' + blob).encode()
    if b'.goported' in root:
        if not root[b'.goported'].startswith(b'040000 tree '):
            raise Blocked('.goported exists but is not a directory')
        folder = entries(base + ':.goported')
        if any(n.lower() in (b'ci.yml', b'ci.yaml') and n != b'ci.yml' for n in folder):
            raise Blocked('Different CI filename already exists')
        if b'ci.yml' in folder:
            if folder[b'ci.yml'] != expected:
                raise Blocked('Existing CI configuration differs or has unexpected mode')
            result['status'] = 'present'
            return
    if not apply:
        result['status'] = 'missing'
        return
    git('read-tree', base)
    git('update-index', '--add', '--cacheinfo', '100644,' + blob + ',' + FILE)
    tree = sha('write-tree')
    identity = {'GIT_AUTHOR_NAME': 'GoPorted PortCI', 'GIT_COMMITTER_NAME': 'GoPorted PortCI',
                'GIT_AUTHOR_EMAIL': 'ci@goported.com', 'GIT_COMMITTER_EMAIL': 'ci@goported.com'}
    candidate = result['commit'] = sha('commit-tree', tree, '-p', base, '-m',
                                      'Configure native PortCI for approved releases', extra=identity)
    if git('rev-list', '--parents', '-n', '1', candidate).split() != [candidate.encode(), base.encode()]:
        raise Blocked('Unexpected parent')
    changes = git('diff-tree', '--no-commit-id', '--name-status', '-r', '-z', base, candidate)
    if changes != b'A\0' + FILE.encode() + b'\0':
        raise Blocked('Candidate must add only .goported/ci.yml')
    if entries(candidate + ':.goported').get(b'ci.yml') != expected:
        raise Blocked('Candidate blob or mode mismatch')
    if git('cat-file', 'blob', candidate + ':' + FILE) != content:
        raise Blocked('Candidate content mismatch')
    if remote_tip() != base:
        raise Blocked('Main moved before publication')
    hook_dir = dirpath / 'trusted-hooks'
    hook_dir.mkdir(mode=0o700)
    hook = hook_dir / 'pre-push'
    hook.write_text(HOOK, encoding='utf-8')
    hook.chmod(0o700)
    token = write_credential(name, wrangler, dirpath)
    write_env = {'PORTCI_BASE': base, 'PORTCI_NEW': candidate,
                 'GIT_CONFIG_COUNT': '1', 'GIT_CONFIG_KEY_0': 'http.extraHeader',
                 'GIT_CONFIG_VALUE_0': 'Authorization: Bearer ' + token}
    try:
        git('push', '--porcelain', private, candidate + ':' + BRANCH,
            extra=write_env, hooks=hook_dir, timeout=55)
    except Blocked:
        # Network errors can happen after a successfully committed push.
        if remote_tip() != candidate:
            raise
    # The fetched public ref must point to the exact verified one-file commit.
    for delay in (0, 1, 2, 4):
        time.sleep(delay)
        if remote_tip() == candidate:
            result['status'] = 'added'
            return
    raise Blocked('Public main does not match candidate; verify before retry')


def process(name, content, apply, wrangler):
    result = {'name': name, 'status': 'blocked'}
    try:
        with TemporaryDirectory(prefix='portci-rollout-') as temp:
            report_state(Path(temp), name, content, apply, wrangler, result)
    except Blocked as exc:
        result['error'] = str(exc)
    except Exception as exc:
        result['error'] = type(exc).__name__
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--file', type=Path, required=True, help='Reviewed library CI definition')
    parser.add_argument('--allowlist', type=Path, default=Path('services/git-edge/hosted-repos.json'))
    parser.add_argument('--repo', help='Inspect or canary one repository')
    parser.add_argument('--wrangler-bin', default='wrangler')
    parser.add_argument('--jobs', type=int, choices=range(1, 9), default=4)
    parser.add_argument('--report', type=Path, help='Atomically updated progress report')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='Apply only to --repo')
    mode.add_argument('--apply-all', action='store_true', help='Apply to all approved repositories')
    mode.add_argument('--verify', action='store_true', help='Fail if any file is missing')
    args = parser.parse_args()
    names = json.loads(args.allowlist.read_text())
    if (type(names) is not list or len(names) != 156 or
        not all(isinstance(n, str) and re.fullmatch('[a-z0-9][a-z0-9_-]{0,62}', n) for n in names)
        or len(set(names)) != 156):
        parser.error('Expected the reviewed list of 156 distinct hosted repositories')
    if args.apply and not args.repo:
        parser.error('--apply requires --repo NAME')
    if args.apply_all and args.repo:
        parser.error('--apply-all cannot include --repo')
    if args.repo is not None:
        if args.repo not in names:
            parser.error('Repository is not in the hosted allowlist')
        names = [args.repo]
    content = args.file.read_bytes()
    if not 0 < len(content) <= 65536 or b'\0' in content:
        parser.error('Invalid definition length or content')
    content.decode('utf-8')
    apply = args.apply or args.apply_all
    wrangler = shutil.which(args.wrangler_bin) if apply else None
    if apply and not wrangler:
        parser.error('Authenticated Wrangler required. Use npx with Node 24 or --wrangler-bin')
    document = {'sha256': hashlib.sha256(content).hexdigest(), 'expected': len(names),
                'mode': 'apply' if apply else ('verify' if args.verify else 'inventory'), 'results': {}}

    def save():
        if args.report:
            with NamedTemporaryFile(mode='w', dir=args.report.parent, delete=False) as fp:
                json.dump(document, fp, sort_keys=True, indent=2)
                fp.write('\n')
            os.replace(fp.name, args.report)

    if args.report and args.report.resolve() in (args.file.resolve(), args.allowlist.resolve()):
        parser.error('Report path must differ from inputs')
    save()
    print('PortCI', document['mode'], 'repositories', len(names), 'sha256', document['sha256'], flush=True)
    counts = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        pending = [pool.submit(process, name, content, apply, wrangler) for name in names]
        for i, done in enumerate(concurrent.futures.as_completed(pending), 1):
            result = done.result()
            status = result['status']
            counts[status] = counts.get(status, 0) + 1
            document['results'][result['name']] = result
            save()
            print(f"[{i}/{len(names)}]", result['name'], status, result.get('error', ''), flush=True)
    print('Total', counts)
    return int(bool(counts.get('blocked') or (args.verify and counts.get('missing'))))


if __name__ == '__main__':
    sys.exit(main())
