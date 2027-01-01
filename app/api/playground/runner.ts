import { Sandbox } from '@vercel/sandbox';
import type { ExampleDoc } from '../../../api/_lib/data';
import type { PlaygroundRequest } from '../../../src/playgroundRequest';

const tags = { purpose: 'library-go-playground' };
const activeStates = new Set(['pending', 'running', 'stopping']);
const second = 1000;
const runWindow = 30 * second;
const maxStarts = 48;

export class PlaygroundBusy extends Error {}

// Count starts across function instances, including recently stopped VMs.
// This is a soft limit, since two requests can pass the check concurrently.
async function checkCapacity(signal: AbortSignal) {
  const { sandboxes } = await Sandbox.list({ tags, limit: maxStarts, signal });
  const recent = sandboxes.filter(s => s.createdAt > Date.now() - runWindow);
  if (recent.length >= maxStarts || recent.filter(s => activeStates.has(s.status)).length >= 6) {
    throw new PlaygroundBusy();
  }
}

// Only this fixed command reaches the shell. Project text is written through
// the SDK. Compile and run without inherited credentials, external networking,
// additional toolchains or module downloads. Bound processes and output too.
const run = String.raw`set -eu
cd /opt/ace/project
ulimit -c 0
ulimit -n 512
ulimit -u 128
ulimit -f 131072
set +e
timeout -k 1s 15s setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs \
  env -i HOME=/tmp PATH=/usr/local/go/bin:/usr/bin:/bin \
  GOPATH=/go GOCACHE=/opt/ace/cache GOTOOLCHAIN=local GOWORK=off GOFLAGS=-mod=readonly \
  GOPROXY=off GOSUMDB=off GOMAXPROCS=2 CGO_ENABLED=0 \
  sh -c 'go build -o /tmp/example . && exec /tmp/example' \
  </dev/null > /tmp/ace-out 2> /tmp/ace-err
result=$?
head -c 32768 /tmp/ace-out
if [ "$(stat -c %s /tmp/ace-out)" -gt 32768 ]; then printf '\n[output truncated]\n'; fi
head -c 16384 /tmp/ace-err >&2
if [ "$(stat -c %s /tmp/ace-err)" -gt 16384 ]; then printf '\n[errors truncated]\n' >&2; fi
exit "$result"`;

export async function runExample(
  input: PlaygroundRequest, example: ExampleDoc, snapshotId: string, signal: AbortSignal,
) {
  const started = Date.now();
  await checkCapacity(signal);
  const box = await Sandbox.create({
    source: { type: 'snapshot', snapshotId },
    persistent: false,
    networkPolicy: 'deny-all',
    timeout: 30 * second,
    resources: { vcpus: 2 },
    tags,
    signal,
  });

  try {
    const files: Record<string, string> = { ...input.files, 'go.mod': example.goMod! };
    if (example.goSum) files['go.sum'] = example.goSum;
    await box.writeFiles(Object.entries(files).map(([name, content]) => ({
      path: '/opt/ace/project/' + name, content, mode: 0o644,
    })), { signal });
    const result = await box.runCommand({ cmd: 'bash', args: ['-c', run], timeoutMs: 20 * second, signal });
    const [stdout, stderr] = await Promise.all([result.stdout(), result.stderr()]);
    return {
      stdout, stderr, exitCode: result.exitCode,
      timedOut: result.exitCode === 124 || result.exitCode === 137,
      durationMs: Date.now() - started,
    };
  } finally {
    // Never reuse a session that has received user files. Cleanup has its
    // own deadline so a Stop click can cancel work without cancelling cleanup.
    await box.stop({ signal: AbortSignal.timeout(4000) }).catch(() => {
      console.warn('Playground stop deferred to the VM timeout');
    });
  }
}
