// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/nextjs';
import { observeRoute } from '../../src/operationalTelemetry';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  metrics: { count: vi.fn(), distribution: vi.fn() },
}));

describe('website API monitoring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('measures route status and latency without consuming streamed responses', async () => {
    const response = new Response('private response');
    const get = observeRoute('/api/search', 'GET', async (_request: Request) => response);
    expect(await get(new Request('https://example.invalid/api/search?q=private'))).toBe(response);
    expect(response.bodyUsed).toBe(false);
    const attributes = { method: 'GET', route: '/api/search', status: 200 };
    expect(Sentry.metrics.count).toHaveBeenCalledWith('goported.server.request', 1, { attributes });
    expect(Sentry.metrics.distribution).toHaveBeenCalledWith('goported.server.duration', expect.any(Number),
      { attributes, unit: 'millisecond' });
    expect(JSON.stringify(vi.mocked(Sentry.logger.info).mock.calls)).not.toContain('private');
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('groups handled failures by endpoint and status and does not make a 429 an issue', async () => {
    for (const status of [429, 503]) {
      const response = new Response('private', { status });
      expect(await observeRoute('/api/chat', 'POST', async () => response)()).toBe(response);
    }
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(expect.objectContaining({ name: 'GoPortedApiError' }),
      expect.objectContaining({ fingerprint: ['goported.api', '/api/chat', 'POST', '503'] }));
    expect(JSON.stringify(vi.mocked(Sentry.captureException).mock.calls)).not.toContain('private');
    expect(Sentry.metrics.count).toHaveBeenCalledWith('goported.server.failure', 1,
      { attributes: { route: '/api/chat', method: 'POST', status: 503 } });
  });

  it('leaves the original exception to the Next request hook without duplicating issues', async () => {
    const error = new Error('private');
    await expect(observeRoute('/api/health', 'GET', async () => { throw error; })()).rejects.toBe(error);
    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(Sentry.logger.error).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(Sentry.logger.error).mock.calls)).not.toContain('private');
  });

  it('returns the original response when monitoring is unavailable', async () => {
    const get = observeRoute('/api/versions', 'GET', async () => new Response('ok'));
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    await get();
    expect(Sentry.metrics.count).not.toHaveBeenCalled();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
    vi.mocked(Sentry.metrics.count).mockImplementationOnce(() => { throw new Error(); });
    expect(await (await get()).text()).toBe('ok');
  });
});
