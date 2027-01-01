const CONTAINER_SCRIPT = "#!/bin/sh\nset -eu\nexport GOPROXY=off GOSUMDB=off GOTOOLCHAIN=local GOWORK=off GOFLAGS='-mod=readonly -p=1' GOMAXPROCS=2 CGO_ENABLED=0\nverify(){\n  casepath=$1\n  id=${casepath%/*}; variant=${casepath#*/}\n  job=$(mktemp -d /tmp/gp-case.XXXXXX)\n  cp -a \"/checks/cases/$casepath/.\" \"$job/\"\n  cd \"$job\"\n  start=$(date +%s)\n  set +e\n  timeout -k 2s 45s go build -o \"$job/program\" . > \"$job/build.log\" 2>&1\n  code=$?\n  if [ \"$code\" -ne 0 ]; then\n    printf 'FAIL %s compile %s %s\\n' \"$casepath\" \"$code\" \"$(tail -4 \"$job/build.log\" | tr '\\n' ' ' | cut -c1-500)\"\n  else\n    timeout -k 2s 20s \"$job/program\" > \"$job/stdout\" 2> \"$job/stderr\"\n    code=$?\n    if [ \"$code\" -eq 0 ] && grep -qx \"gp-verified-$id-$variant\" \"$job/stderr\"; then\n      printf 'PASS %s %ss\\n' \"$casepath\" \"$(( $(date +%s)-start ))\"\n    else\n      printf 'FAIL %s execute %s %s\\n' \"$casepath\" \"$code\" \"$(tail -4 \"$job/stderr\" | tr '\\n' ' ' | cut -c1-500)\"\n    fi\n  fi\n  set -e\n  cd /tmp\n  rm -rf \"$job\"\n}\ncase \"${1:-}\" in\n --one) verify \"$2\"; exit 0 ;;\nesac\ncat /checks/case-list.txt | xargs -P 2 -n 1 /bin/sh /checks/verify.sh --one\n";
// Offline regression check for the pinned Cloudflare Go image. Never use this
// script to run submitted code. Prepare the committed example context first:
// node scripts/prepare-cloudflare-playground-context.mjs
// node --experimental-strip-types scripts/verify-cloudflare-playground-image.mjs IMAGE [CONTEXT]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LIBS } from '../src/data.ts';
import { quickStarts } from '../src/quickStarts.ts';

const [image, context = '.cloudflare-playground-build'] = process.argv.slice(2);
assert(image && !image.startsWith('-'), 'Pass an already-built local Docker image or image ID');
const projectRoot = resolve(context, 'projects');
const dirs = (await readdir(projectRoot, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name);
const expected = new Set(dirs);
const temp = await realpath(await mkdtemp(join(tmpdir(), 'goported-image-check-')));
const cases = [];
const alias = id => id === 'socketio' ? 'socket.io' : id;

try {
  for (const lib of LIBS) {
    const id = lib.id;
    assert(/^[a-z0-9][a-z0-9.-]*$/.test(id), 'Invalid library ID');
    const folder = alias(id);
    assert(expected.delete(folder), 'Missing or duplicate project: ' + id);
    const project = join(projectRoot, folder);
    const main = await readFile(join(project, 'main.go'), 'utf8');
    const quick = lib.tool ? main : quickStarts[id];
    for (const [variant, source] of [['project', main], ['quick', quick]]) {
      if (!source && variant === 'quick') continue;
      assert(source?.trim(), 'Empty example: ' + id);
      const name = id + '/' + variant;
      const path = join(temp, 'cases', name);
      await mkdir(path, { recursive: true });
      if (variant === 'project') {
        await cp(project, path, { recursive: true, force: true });
      } else {
        for (const file of ['go.mod', 'go.sum']) await cp(join(project, file), join(path, file));
      }
      await writeFile(join(path, 'main.go'), source + '\nfunc init() { println("gp-verified-' + id + '-' + variant + '") }\n');
      cases.push(name);
    }
  }
  assert.equal(expected.size, 0, 'Unexpected project folders: ' + [...expected].join(', '));
  assert.equal(cases.filter(c => c.endsWith('/project')).length, LIBS.length);
  await writeFile(join(temp, 'case-list.txt'), cases.join('\n') + '\n');
  await writeFile(join(temp, 'verify.sh'), CONTAINER_SCRIPT);
  const result = spawnSync('docker', [
    'run', '--rm', '--pull=never', '--platform', 'linux/amd64',
    '--network', 'none', '--memory', '5g', '--cpus', '3',
    '--pids-limit', '384', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--mount', 'type=bind,source=' + temp + ',target=/checks,readonly',
    '--entrypoint', '/bin/sh', image, '/checks/verify.sh',
  ], { encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 });
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Docker did not complete');
  const pass = (result.stdout ?? '').split('\n').filter(line => line.startsWith('PASS ')).map(line => line.split(' ')[1]);
  const failed = (result.stdout ?? '').split('\n').filter(line => line.startsWith('FAIL '));
  assert.deepEqual(pass.sort(), [...cases].sort(), 'Missing or failed executions');
  assert.equal(failed.length, 0);
  console.log('Verified', cases.length, 'executions:', LIBS.length, 'full projects and', cases.length - LIBS.length, 'quick examples.');
} finally {
  await rm(temp, { recursive: true, force: true });
}
