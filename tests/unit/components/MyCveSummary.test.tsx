import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MyCveSummary } from '../../../src/components/MyCveSummary';

const catalog = { syncedAt: '2026-12-31T17:15:00.000Z', stale: false };

describe('MyCVE on the Security page', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows the public catalog date separately, without inventing project results', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ catalog, project: { state: 'private' } })));
    render(<MyCveSummary />);
    expect(await screen.findByText(/CVE catalog synced/)).toBeVisible();
    expect(screen.getByRole('status').querySelector('time')).toHaveAttribute('datetime', catalog.syncedAt);
    expect(screen.queryByText('Open project findings')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://mycve.io/app/projects');
  });

  it('retries failures, labels stale data and shows only published counts', async () => {
    const open = { critical: 0, high: 1, medium: 2, low: 4, none: 0 };
    const retry = { catalog: { ...catalog, stale: true }, project: { state: 'published', open } };
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json(retry)));
    render(<MyCveSummary />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/Catalog delayed/)).toBeVisible();
    expect(screen.getByText('Open project findings').parentElement).toHaveTextContent('1 high');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
