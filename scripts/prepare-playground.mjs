// Run with Vercel OIDC credentials from the linked website project, after
// scripts/build-graph-data.ts. Only trusted, committed examples belong here.
// This one-time builder has restricted network access. It never runs a sample.
import { Sandbox } from '@vercel/sandbox';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const root = 'public/example-projects';
const projects = (await readdir(root)).filter(name => name.endsWith('.json'));
const folders = await readdir('examples', { withFileTypes: true });
const modules = new Set(folders.filter(entry => entry.isDirectory()).map(entry => entry.name));
const files = [];
for (const filename of projects) {
  const doc = JSON.parse(await readFile(join(root, filename), 'utf8'));
  if (!doc.goMod || !doc.code || filename !== doc.library + '.json' || !modules.delete(doc.library)) {
    throw new Error('Invalid project ' + filename);
  }
  const assets = { 'main.go': doc.code, 'go.mod': doc.goMod, 'go.sum': doc.goSum };
  for (const file of doc.files ?? []) assets[file.name] = file.content;
  for (const [name, content] of Object.entries(assets)) {
    if (name.split('/').some(part => !/^[\w-][\w.-]*$/.test(part))) throw new Error('Invalid asset ' + name);
    if (content) files.push({ path: '/opt/ace/modules/' + doc.library + '/' + name, content });
  }
}
if (!projects.length || modules.size) throw new Error('Regenerate example data first. Missing ' + [...modules]);

const prepare = String.raw`set -eu
mkdir -p /opt/ace/cache /opt/ace/project
chown 65534:65534 /opt/ace/cache /opt/ace/project
export GOCACHE=/opt/ace/cache GOPATH=/go GOPROXY=https://proxy.golang.org GOTOOLCHAIN=local CGO_ENABLED=0 GOWORK=off GOMAXPROCS=2
printf '%s\n' /opt/ace/modules/* | xargs -P 3 -n1 sh -c '
  cd "$1"
  id=$(basename "$PWD")
  if (go mod download && go build -mod=readonly -o /dev/null . && if [ "$id" = reactcli ]; then go build -o /dev/null goported.com/reactcli; fi) >/tmp/cache-$id 2>&1; then
    echo "$id ok"
  else
    echo "$id FAILED"
    tail -4 /tmp/cache-$id
  fi
' _ | tee /tmp/cache-summary
du -sh /opt/ace/cache /go/pkg/mod`;
const clean = String.raw`set -eu
chown -R 65534:65534 /opt/ace/cache /opt/ace/project
rm -rf /opt/ace/modules
rm -f /tmp/cache-*
find /go/pkg/mod/cache/download -name '*.zip' -delete
du -sh /opt/ace/cache /go/pkg/mod`;

const box = await Sandbox.create({
  image: 'go:1.25.2',
  timeout: 20 * 60_000,
  resources: { vcpus: 4 },
  networkPolicy: { allow: ['proxy.golang.org', 'sum.golang.org', 'storage.googleapis.com'] },
  tags: { purpose: 'playground-cache' },
});
let complete = false;
try {
  console.log('Preparing', projects.length, 'modules in', box.name);
  for (let i = 0; i < files.length; i += 80) await box.writeFiles(files.slice(i, i + 80));
  const result = await box.runCommand({ cmd: 'sh', args: ['-c', prepare], timeoutMs: 840_000 });
  const log = await result.stdout();
  console.log(log, await result.stderr());
  if (result.exitCode || log.split('\n').filter(line => line.endsWith(' ok')).length !== projects.length) {
    throw new Error('One or more projects did not compile');
  }
  const cleanup = await box.runCommand('sh', ['-c', clean]);
  if (cleanup.exitCode) throw new Error(await cleanup.stderr());
  await box.updateNetworkPolicy('deny-all');
  const snapshot = await box.snapshot({ expiration: 0 });
  complete = true;
  console.log('GO_PLAYGROUND_SNAPSHOT_ID=' + snapshot.snapshotId);
} finally {
  if (!complete) await box.stop();
}
