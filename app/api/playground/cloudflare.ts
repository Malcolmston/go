import type { PlaygroundRequest } from '../../../src/playgroundRequest';
import { PlaygroundBusy } from './runner';

type Bindings = {
  PLAYGROUND_RUNNER: { fetch(request: Request): Promise<Response> };
  PLAYGROUND_IP_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
};

export async function cloudflarePlayground(): Promise<Bindings | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const { env } = getCloudflareContext();
    const bindings = env as typeof env & Partial<Bindings>;
    if (bindings.PLAYGROUND_RUNNER && bindings.PLAYGROUND_IP_LIMIT) return bindings as Bindings;
    return null;
  } catch {
    return null;
  }
}

export async function runCloudflareExample(
  bindings: Bindings, request: Request, input: PlaygroundRequest, signal: AbortSignal,
) {
  // Cloudflare supplies this header; unrecognized callers share the unknown key.
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  if (!(await bindings.PLAYGROUND_IP_LIMIT.limit({ key: ip })).success) throw new PlaygroundBusy();
  const response = await bindings.PLAYGROUND_RUNNER.fetch(new Request('https://goported-runner.internal/run', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal,
  }));
  if (response.status === 429) throw new PlaygroundBusy();
  if (!response.ok) throw Error('Cloudflare runner unavailable');
  const result = await response.json() as Record<string, unknown>;
  if (typeof result.stdout !== 'string' || result.stdout.length > 34*1024 ||
      typeof result.stderr !== 'string' || result.stderr.length > 18*1024 ||
      typeof result.exitCode !== 'number' || !Number.isInteger(result.exitCode) ||
      typeof result.durationMs !== 'number' || !Number.isFinite(result.durationMs) ||
      typeof result.timedOut !== 'boolean') throw Error('Invalid Cloudflare runner response');
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode,
    durationMs: result.durationMs, timedOut: result.timedOut };
}
