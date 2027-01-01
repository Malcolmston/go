import { afterEach, describe, expect, it, vi } from 'vitest';
import { replayAllowed, sessionKey } from '../../src/browserTelemetry';

const { init, profiling } = vi.hoisted(() => ({
  init: vi.fn(), profiling: vi.fn(() => ({ name: 'BrowserProfiling' })),
}));
vi.mock('@sentry/nextjs', () => ({
  init, browserProfilingIntegration: profiling, captureRouterTransitionStart: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.removeItem(sessionKey);
  history.replaceState({}, '', '/');
});

describe('Sentry browser sampling', () => {
  it.each([
    { dsn: true, signal: {}, enabled: true },
    { dsn: true, signal: { globalPrivacyControl: true }, enabled: false },
    { dsn: true, signal: { doNotTrack: '1' }, enabled: false },
    { dsn: false, signal: {}, enabled: false },
  ])('honors the browser and site settings %j', async ({ dsn, signal, enabled }) => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', dsn ? 'https://public@example.invalid/1' : '');
    vi.stubGlobal('navigator', signal);
    await import('../../instrumentation-client');
    expect(profiling).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(init).toHaveBeenCalledWith(expect.objectContaining({
      integrations: enabled ? [{ name: 'BrowserProfiling' }] : [],
      profileSessionSampleRate: enabled ? 0.1 : 0, profileLifecycle: 'trace',
      replaysSessionSampleRate: 0.1, replaysOnErrorSampleRate: 1,
    }));
  });

  it('prevents recording an initial snapshot with URL parameters or private paths', () => {
    localStorage.setItem(sessionKey, 'yes');
    for (const path of ['/ask?q=private', '/ask#private', '/private']) {
      history.replaceState({}, '', path);
      expect(replayAllowed()).toBe(false);
    }
    history.replaceState({}, '', '/lib/express');
    expect(replayAllowed()).toBe(true);
  });
});
