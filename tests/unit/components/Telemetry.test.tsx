import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import Telemetry from '../../../app/Telemetry';

const { route, log, install, replay, processor, count, distribution } = vi.hoisted(() => ({
  route: { pathname: '/' }, log: vi.fn(), install: vi.fn(), replay: vi.fn(),
  processor: vi.fn(), count: vi.fn(), distribution: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('@sentry/nextjs', () => ({
  logger: { info: log }, addIntegration: install, replayIntegration: replay,
  addEventProcessor: processor, metrics: { count, distribution },
}));

const key = 'goported-analytics-v1';

describe('Automatic anonymous analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
    route.pathname = '/';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });

  it('records views by default without a footer control or new session replay enrollment', () => {
    const { container, rerender } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(log).toHaveBeenCalledWith('goported.page_view', expect.objectContaining({ route: '/' }));
    route.pathname = '/about';
    rerender(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(log).toHaveBeenCalledWith('goported.page_view', expect.objectContaining({ route: '/about' }));
    expect(count).toHaveBeenCalledWith('goported.page_view', 1, { attributes: { route: '/about' } });
    expect(localStorage.getItem(key)).toBeNull();
    expect(install).not.toHaveBeenCalled();
  });

  it('keeps control text and private elements out of interaction logs', () => {
    const { getByText } = render(<><Telemetry /><button>Example user content</button>
      <div data-private><button>Private control</button></div></>);
    log.mockClear();
    count.mockClear();
    fireEvent.click(getByText('Example user content'));
    fireEvent.click(getByText('Private control'));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('goported.interaction', expect.objectContaining({ kind: 'button' }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('Example user content');
    expect(count.mock.calls).toEqual([['goported.interaction', 1, {
      attributes: { route: '/', component: 'unannotated', kind: 'button' },
    }]]);
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('respects %j', signal => {
    localStorage.setItem(key, 'yes');
    vi.stubGlobal('navigator', signal);
    const { container } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(install).not.toHaveBeenCalled();
    expect(count).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('records non-overlapping dwell time with a route template and no session ID', () => {
    vi.useFakeTimers();
    route.pathname = '/lib/express';
    const { unmount } = render(<Telemetry />);
    vi.advanceTimersByTime(1200);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    vi.advanceTimersByTime(500);
    state.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    vi.advanceTimersByTime(800);
    unmount();
    state.mockRestore();
    const dimensions = { unit: 'millisecond', attributes: { route: '/lib/:library' } };
    expect(distribution.mock.calls).toEqual([
      ['goported.page_dwell', 1200, dimensions], ['goported.page_dwell', 800, dimensions],
    ]);
  });

  it('installs masked replay only with explicit permission and strips metadata at send time', () => {
    localStorage.setItem(key, 'yes');
    render(<Telemetry />);
    expect(install).toHaveBeenCalledOnce();
    const options = replay.mock.calls[0][0];
    expect(options).toMatchObject({
      maskAllText: true, maskAllInputs: true, blockAllMedia: true, networkCaptureBodies: false,
      block: expect.arrayContaining(['.ace_editor', '.gp-output', '.ask-msg', 'form', '[data-private]']),
    });
    expect(options.beforeAddRecordingEvent({ data: 'private' })).toBeNull();
    const scrub = processor.mock.calls[0][0];
    const event = { type: 'replay_event', urls: ['/ask'], request: { url: 'private' },
      user: { id: 'private' }, segment_names: ['private'], extra: { code: 'private' } };
    expect(scrub({ ...event })).toEqual({ type: 'replay_event', urls: ['/ask'], segment_names: [] });
    expect(scrub({ ...event, urls: ['/explore?q=private'] })).toBeNull();
    expect(scrub({ ...event, urls: ['/ask#private'] })).toBeNull();
    expect(scrub({ type: 'transaction' })).toEqual({ type: 'transaction' });
    localStorage.removeItem(key);
    expect(scrub(event)).toBeNull();
  });

  it('does nothing when Sentry is not configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    render(<Telemetry />);
    expect(log).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
  });
});
