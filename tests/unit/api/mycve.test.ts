import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../app/api/security/mycve/route';
import snapshot from '../../../app/security/mycve-snapshot.json';

const mockFetch = vi.fn();
const sync = { last_success_at: '2026-12-31T17:15:00Z', stale: false };
const advisory = {
  cve_id: 'CVE-2099-1001', state: 'PUBLISHED', title: ' Sample public advisory ', severity: 'HIGH',
  score: 7.5, date_published: '2026-12-30T13:15:00Z', in_stack: 42, target: 'private workspace',
};
const open = { critical: 1, high: 2, medium: 0, low: 5, none: 3 };
const project = { id: 10, workspace_id: 15, asset_count: 1, open, name: 'private project' };

function enableProject() {
  vi.stubEnv('MYCVE_PUBLIC_PROJECT_ID', '10');
  vi.stubEnv('MYCVE_WORKSPACE_ID', '15');
  vi.stubEnv('MYCVE_TOKEN', 'test-value');
}

describe('MyCVE summary endpoint', () => {
  beforeEach(() => {
    mockFetch.mockReset().mockResolvedValueOnce(Response.json({ cve_sync: sync, db: 'internal' }));
    vi.stubGlobal('fetch', mockFetch);
    vi.stubEnv('MYCVE_PUBLIC_PROJECT_ID', undefined);
    vi.stubEnv('MYCVE_WORKSPACE_ID', undefined);
    vi.stubEnv('MYCVE_TOKEN', undefined);
    vi.stubEnv('MYCVE_CATALOG_TOKEN', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('uses the snapshot and never sends the project token to the catalog', async () => {
    vi.stubEnv('MYCVE_TOKEN', 'test-value');
    const response = await GET();
    expect(await response.json()).toEqual({
      feed: snapshot,
      catalog: { syncedAt: '2026-12-31T17:15:00.000Z', stale: false }, project: { state: 'private' },
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('https://mycve.io/api/health',
      expect.objectContaining({ headers: undefined, redirect: 'error' }));
    expect(response.headers.get('Cache-Control')).toMatch(/s-maxage=30(?:,|$)/);
  });

  it('returns only public fields, excludes rejected or invalid records and deduplicates CVE IDs', async () => {
    vi.stubEnv('MYCVE_CATALOG_TOKEN', 'catalog-only');
    mockFetch.mockResolvedValueOnce(Response.json({
      data: [
        advisory,
        { ...advisory, title: 'Duplicate' },
        { ...advisory, cve_id: 'CVE-2099-1002', state: 'REJECTED' },
        { ...advisory, cve_id: 'invalid' },
        { ...advisory, cve_id: 'CVE-2099-1003', title: null, score: 11, severity: 'invalid', date_published: 'unknown' },
      ],
      next_cursor: 'internal',
    }));
    const response = await GET();
    const summary = await response.json();
    expect(summary.feed).toEqual({
      source: 'live',
      fetchedAt: expect.any(String),
      issues: [
        { id: 'CVE-2099-1001', title: 'Sample public advisory', severity: 'high', score: 7.5, publishedAt: '2026-12-30T13:15:00.000Z' },
        { id: 'CVE-2099-1003', title: 'No title provided', severity: 'unknown', score: null, publishedAt: null },
      ],
    });
    expect(new Date(summary.feed.fetchedAt).toISOString()).toBe(summary.feed.fetchedAt);
    expect(summary.project).toEqual({ state: 'private' });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenNthCalledWith(1, 'https://mycve.io/api/health',
      expect.objectContaining({ headers: undefined, redirect: 'error' }));
    expect(mockFetch).toHaveBeenNthCalledWith(2, 'https://mycve.io/api/v1/cves?limit=24',
      expect.objectContaining({ headers: { Authorization: 'Bearer catalog-only' }, redirect: 'error' }));
    expect(response.headers.get('Cache-Control')).toMatch(/s-maxage=300(?:,|$)/);
  });

  it('reuses only sanitized public records at the edge, separate from project and sync data', async () => {
    enableProject();
    vi.stubEnv('MYCVE_CATALOG_TOKEN', 'catalog-only');
    const store = new Map<string, Response>();
    const cache = {
      match: vi.fn(async (key: string) => store.get(key)?.clone()),
      put: vi.fn(async (key: string, value: Response) => { store.set(key, value); }),
    };
    vi.stubGlobal('caches', { default: cache });
    mockFetch.mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json({ data: [advisory] }));
    const first = await (await GET()).json();
    expect(first.project).toEqual({ state: 'published', open });
    expect(cache.put).toHaveBeenCalledTimes(1);
    const saved = cache.put.mock.calls[0][1];
    expect(await saved.clone().json()).toEqual(first.feed);
    expect(saved.headers.get('Cache-Control')).toContain('max-age=300');
    expect(await saved.clone().text()).not.toContain('private workspace');

    vi.stubEnv('MYCVE_PUBLIC_PROJECT_ID', undefined);
    mockFetch.mockResolvedValueOnce(Response.json({ cve_sync: { ...sync, stale: true } }));
    const second = await (await GET()).json();
    expect(second.feed).toEqual(first.feed);
    expect(second.catalog.stale).toBe(true);
    expect(second.project).toEqual({ state: 'private' });
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('limits a full catalog page to twelve published advisories', async () => {
    vi.stubEnv('MYCVE_CATALOG_TOKEN', 'catalog-only');
    const data = Array.from({ length: 24 }, (_, i) => ({ ...advisory, cve_id: 'CVE-2099-' + (2000 + i) }));
    mockFetch.mockResolvedValueOnce(Response.json({ data }));
    const { feed } = await (await GET()).json();
    expect(feed.source).toBe('live');
    expect(feed.issues).toHaveLength(12);
    expect(feed.issues[11].id).toBe('CVE-2099-2011');
  });

  it.each([
    { reason: 'empty', data: [], status: 200 },
    { reason: 'malformed', data: null, status: 200 },
    { reason: 'unpublished', data: [{ ...advisory, state: 'REJECTED' }], status: 200 },
    { reason: 'unavailable', data: [advisory], status: 503 },
  ])('uses the dated snapshot if the live feed is $reason', async ({ data, status }) => {
    vi.stubEnv('MYCVE_CATALOG_TOKEN', 'catalog-only');
    mockFetch.mockResolvedValueOnce(Response.json({ data }, { status }));
    const response = await GET();
    const summary = await response.json();
    expect(summary.feed).toEqual(snapshot);
    expect(summary.feed.source).toBe('snapshot');
    expect(summary.catalog).not.toBeNull();
    expect(response.headers.get('Cache-Control')).toMatch(/s-maxage=30(?:,|$)/);
  });

  it('only returns open severity counts from the approved project', async () => {
    enableProject();
    mockFetch.mockResolvedValueOnce(Response.json({ ...project, open: { ...open, other: 'private' } }));
    const summary = await (await GET()).json();
    expect(summary.project).toEqual({ state: 'published', open });
    expect(mockFetch).toHaveBeenLastCalledWith('https://mycve.io/api/v1/projects/10',
      expect.objectContaining({ headers: { Authorization: 'Bearer test-value', 'X-Mycve-Workspace': '15' }, redirect: 'error' }));
  });

  it.each([
    { workspace_id: 11 }, { id: 5 }, { asset_count: 0 }, { open: null },
    { open: { ...open, high: -1 } }, { open: { ...open, low: '0' } },
  ])('withholds incomplete or mismatched data %j', async invalid => {
    enableProject();
    mockFetch.mockResolvedValueOnce(Response.json({ ...project, ...invalid }));
    const response = await GET();
    const summary = await response.json();
    expect(summary.project).toEqual({ state: 'unavailable' });
    expect(summary.catalog).not.toBeNull();
    expect(response.headers.get('Cache-Control')).toMatch(/s-maxage=30(?:,|$)/);
  });

  it('does not request project data with incomplete configuration', async () => {
    vi.stubEnv('MYCVE_PUBLIC_PROJECT_ID', '10');
    expect((await (await GET()).json()).project).toEqual({ state: 'unavailable' });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the public feed, sync time and project counts independent on malformed timestamps and timeouts', async () => {
    enableProject();
    mockFetch.mockReset()
      .mockResolvedValueOnce(Response.json({ cve_sync: { ...sync, last_success_at: 'bad date' } }))
      .mockResolvedValueOnce(Response.json(project));
    expect(await (await GET()).json()).toEqual({ catalog: null, feed: snapshot, project: { state: 'published', open } });
    vi.stubEnv('MYCVE_CATALOG_TOKEN', 'catalog-only');
    mockFetch.mockRejectedValue(new Error('timeout'));
    expect(await (await GET()).json()).toEqual({ catalog: null, feed: snapshot, project: { state: 'unavailable' } });
  });
});
