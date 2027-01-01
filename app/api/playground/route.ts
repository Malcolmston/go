import { observeRoute } from '../../../src/operationalTelemetry';
import { getExample } from '../../../api/_lib/data';
import { parsePlaygroundRequest } from '../../../src/playgroundRequest';
import { PlaygroundBusy, runExample } from './runner';
import { cloudflarePlayground, runCloudflareExample } from './cloudflare';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const maxRequestBytes = 192 * 1024;
const clients = new Map<string, { count: number; expires: number }>();
let active = 0;

function reply(body: unknown, status = 200) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  if (status === 429) headers.set('Retry-After', '15');
  return Response.json(body, { status, headers });
}

// Per-instance burst protection in addition to the project-level VM budget.
function allowed(request: Request) {
  const now = Date.now();
  const client = request.headers.get('cf-connecting-ip') || request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'local';
  const entry = clients.get(client);
  if (entry && entry.expires > now) return ++entry.count <= 16;
  if (clients.size >= 2048) {
    for (const [key, value] of clients) if (value.expires <= now) clients.delete(key);
    if (clients.size >= 2048) return false;
  }
  clients.set(client, { count: 1, expires: now + 15_000 });
  return true;
}

async function readInput(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxRequestBytes) {
      await reader.cancel();
      throw new RangeError();
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

async function handlePOST(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host') ?? new URL(request.url).host;
  // Next normalizes loopback URLs to localhost. Match the browser's actual
  // Host header, allowing HTTP only on the local development server.
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== 'https://' + host && !(local && origin === 'http://' + host))) {
    return reply({ error: 'Open the playground on this site to run code.' }, 403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return reply({ error: 'Send a JSON project.' }, 415);
  }
  if (Number(request.headers.get('content-length')) > maxRequestBytes) {
    return reply({ error: 'Project too large.' }, 413);
  }
  let body: unknown;
  try {
    body = await readInput(request);
  } catch (error) {
    return error instanceof RangeError
      ? reply({ error: 'Project too large.' }, 413)
      : reply({ error: 'Invalid JSON.' }, 400);
  }
  const library = body && typeof body === 'object' && 'library' in body ? body.library : null;
  const example = typeof library === 'string' ? getExample(library) : null;
  const input = parsePlaygroundRequest(body, example);
  if (!input || !example?.goMod) {
    return reply({ error: 'Check main.go and project file names. Each file must be under 80 KiB, and the project under 128 KiB.' }, 400);
  }
  const cf = await cloudflarePlayground();
  const snapshotId = process.env.GO_PLAYGROUND_SNAPSHOT_ID?.trim();
  if (!cf && (!snapshotId || process.env.NEXT_PUBLIC_DEPLOY_ENV === 'cloudflare-production')) {
    return reply({ error: 'The Go runner is not configured for this deployment.' }, 503);
  }
  const busy = () => reply({ error: 'The playground is busy. Try again in 15 seconds.' }, 429);
  if (active >= 6 || !allowed(request)) return busy();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(cf ? 110_000 : 32_000)]);

  active++;
  try {
    if (cf) return reply(await runCloudflareExample(cf, request, input, signal));
    return reply(await runExample(input, example, snapshotId!, signal));
  } catch (error) {
    if (error instanceof PlaygroundBusy) return busy();
    if (signal.aborted) return reply({ error: 'Execution was stopped or timed out.' }, 408);
    // Log only the failure class and status. Never log submitted source.
    console.warn('Go playground unavailable', error instanceof Error ? error.name : 'unknown',
      error && typeof error === 'object' && 'status' in error ? error.status : '');
    return reply({ error: 'Could not start the Go runner. Try again shortly.' }, 503);
  } finally {
    active--;
  }
}

export const POST = observeRoute('/api/playground', 'POST', handlePOST);
