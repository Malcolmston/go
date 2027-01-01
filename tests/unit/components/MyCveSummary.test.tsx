import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MyCveSummary, type MyCveFeed } from '../../../src/components/MyCveSummary';

const catalog = { syncedAt: '2026-12-31T17:15:00.000Z', stale: false };
const project = { state: 'private' };
const feed: MyCveFeed = {
  source: 'live',
  fetchedAt: '2026-12-30T12:30:00.000Z',
  issues: Array.from({ length: 14 }, (_, index) => ({
    id: 'CVE-TEST-' + (index + 1),
    title: 'Sample advisory ' + (index + 1),
    publishedAt: index === 0 ? '2026-12-28T15:00:00Z' : null,
    severity: index === 0 ? 'high' : 'unknown',
    score: index === 0 ? 7 : null,
  })),
};

describe('MyCVE on the Security page', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('renders public advisories inline, separate from project findings, without leaving the site', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ catalog, project, feed }));
    vi.stubGlobal('fetch', request);
    render(<MyCveSummary />);
    expect(await screen.findByText(/CVE catalog synced/)).toBeVisible();
    expect(screen.getByRole('status').querySelector('time')).toHaveAttribute('datetime', catalog.syncedAt);
    expect(screen.getByText(/no confirmed link to GoPorted/)).toBeVisible();
    expect(screen.getByText('Sample advisory 1')).toBeVisible();
    expect(screen.getByText('CVE-TEST-1')).toBeVisible();
    expect(screen.getByText('Dec 28, 2026')).toBeVisible();
    expect(screen.getByText('7.0')).toBeVisible();
    expect(screen.getAllByText('Unrated')).toHaveLength(2);
    expect(screen.queryByText('Open project findings')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(request).toHaveBeenCalledWith('/api/security/mycve', expect.anything());
  });

  it('searches beyond the preview without re-fetching or including extra records', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ catalog, project, feed }));
    vi.stubGlobal('fetch', request);
    render(<MyCveSummary />);
    const search = await screen.findByRole('searchbox');
    fireEvent.change(search, { target: { value: 'test-12' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('CVE-TEST-12')).toBeVisible();
    fireEvent.change(search, { target: { value: 'test-13' } });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('expands to at most twelve advisories and collapses without another request', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ catalog, project, feed }));
    vi.stubGlobal('fetch', request);
    render(<MyCveSummary />);
    const button = await screen.findByRole('button', { name: 'Show all 12 advisories' });
    expect(button).toHaveAttribute('aria-controls', screen.getByRole('list').id);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer advisories' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('keeps an initial snapshot visible and labels its date even if the catalog sync is newer', async () => {
    const snapshot = { ...feed, source: 'snapshot' as const };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ feed: null, catalog, project })));
    render(<MyCveSummary initialFeed={snapshot} />);
    expect(screen.getByText('Sample advisory 1')).toBeVisible();
    expect(screen.getByText(/Snapshot from/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeVisible();
    expect(screen.getByRole('status').querySelector('time')).toHaveAttribute('datetime', feed.fetchedAt);
    expect(screen.queryByText(/CVE catalog synced/)).toBeNull();
    expect(screen.getByText('Sample advisory 1')).toBeVisible();
  });

  it('shows an honest empty state when a successful response has no published items', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ feed: { ...feed, issues: [] }, catalog, project })));
    render(<MyCveSummary />);
    expect(await screen.findByText('No published advisories in this update.')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('retries failures, labels stale data and shows only published counts', async () => {
    const open = { critical: 0, high: 1, medium: 2, low: 4, none: 0 };
    const retry = { catalog: { ...catalog, stale: true }, project: { state: 'published', open }, feed };
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json(retry)));
    render(<MyCveSummary />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/Catalog delayed/)).toBeVisible();
    expect(screen.getByText('Open project findings').parentElement).toHaveTextContent('1 high');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
