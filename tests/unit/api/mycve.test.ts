import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../app/api/security/mycve/route';

const mockFetch = vi.fn();
const sync = { last_success_at: '2026-12-31T17:15:00Z', stale: false };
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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('only requests public sync metadata without a project opt-in', async () => {
    vi.stubEnv('MYCVE_TOKEN', 'test-value');
    const response = await GET();
    expect(await response.json()).toEqual({
      catalog: { syncedAt: '2026-12-31T17:15:00.000Z', stale: false }, project: { state: 'private' },
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('https://mycve.io/api/health',
      expect.objectContaining({ headers: undefined, redirect: 'error' }));
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=300');
  });

  it('only returns open severity counts from the approved project', async () => {
    enableProject();
    mockFetch.mockResolvedValueOnce(Response.json({ ...project, open: { ...open, other: 'private' } }));
    const summary = await (await GET()).json();
    expect(summary.project).toEqual({ state: 'published', open });
    expect(mockFetch).toHaveBeenLastCalledWith('https://api.mycve.io/v1/projects/10',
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
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=30');
  });

  it('does not request project data with incomplete configuration', async () => {
    vi.stubEnv('MYCVE_PUBLIC_PROJECT_ID', '10');
    expect((await (await GET()).json()).project).toEqual({ state: 'unavailable' });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the two sources independent on malformed timestamps and timeouts', async () => {
    enableProject();
    mockFetch.mockReset()
      .mockResolvedValueOnce(Response.json({ cve_sync: { ...sync, last_success_at: 'bad date' } }))
      .mockResolvedValueOnce(Response.json(project));
    expect(await (await GET()).json()).toEqual({ catalog: null, project: { state: 'published', open } });
    mockFetch.mockRejectedValue(new Error('timeout'));
    expect(await (await GET()).json()).toEqual({ catalog: null, project: { state: 'unavailable' } });
  });
});
