import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import Telemetry from '../../../app/Telemetry';

const { route, log, install } = vi.hoisted(() => ({
  route: { pathname: '/' }, log: vi.fn(), install: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('@sentry/nextjs', () => ({
  logger: { info: log }, addIntegration: install, replayIntegration: vi.fn(), getReplay: vi.fn(),
}));

const key = 'goported-analytics-v1';

describe('Automatic anonymous analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
    route.pathname = '/';
  });

  afterEach(() => {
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
    expect(localStorage.getItem(key)).toBeNull();
    expect(install).not.toHaveBeenCalled();
  });

  it('keeps control text and private elements out of interaction logs', () => {
    const { getByText } = render(<><Telemetry /><button>Example user content</button>
      <div data-private><button>Private control</button></div></>);
    log.mockClear();
    fireEvent.click(getByText('Example user content'));
    fireEvent.click(getByText('Private control'));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('goported.interaction', expect.objectContaining({ kind: 'button' }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('Example user content');
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('respects %j', signal => {
    vi.stubGlobal('navigator', signal);
    const { container } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(install).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('does nothing when Sentry is not configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    render(<Telemetry />);
    expect(log).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
  });
});
