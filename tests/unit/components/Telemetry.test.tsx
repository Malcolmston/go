import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Telemetry from '../../../app/Telemetry';

const { route, log, install } = vi.hoisted(() => ({
  route: { pathname: '/' }, log: vi.fn(), install: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('@sentry/nextjs', () => ({
  logger: { info: log }, addIntegration: install, replayIntegration: vi.fn(), getReplay: vi.fn(),
}));

const preference = 'goported-analytics-v1';

describe('Analytics preference in the shared footer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
    route.pathname = '/';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    localStorage.removeItem(preference);
    sessionStorage.removeItem(preference);
  });

  it('hides the entire row only on Home and leaves analytics off by default', () => {
    const { container, rerender } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();

    route.pathname = '/about';
    rerender(<Telemetry />);
    expect(screen.getByRole('button', { name: /Optional analytics: off/i })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/Anonymous usage and masked session replay/)).toBeVisible();

    route.pathname = '/';
    rerender(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(localStorage.getItem(preference)).toBeNull();
    expect(sessionStorage.getItem(preference)).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
  });

  it('preserves an existing opt-in when the home control is hidden', () => {
    localStorage.setItem(preference, 'yes');
    const { container, rerender } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(log).toHaveBeenCalledWith('goported.page_view', expect.objectContaining({ route: '/' }));
    route.pathname = '/about';
    rerender(<Telemetry />);
    expect(screen.getByRole('button', { name: /Optional analytics: on/i })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem(preference)).toBe('yes');
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('respects %j even with a saved opt-in', signal => {
    vi.stubGlobal('navigator', signal);
    route.pathname = '/about';
    localStorage.setItem(preference, 'yes');
    const { container } = render(<Telemetry />);
    expect(container).toBeEmptyDOMElement();
    expect(install).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(localStorage.getItem(preference)).toBe('yes');
    expect(sessionStorage.getItem(preference)).toBeNull();
  });
});
