// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../app/api/repository/route';

afterEach(() => { vi.unstubAllGlobals(); });

function get(query = '') {
  return GET(new Request('https://goported.com/api/repository' + query));
}

describe('Go Repository', () => {
  it('lists only unique GoPorted module names, never proxy-supplied links', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ modules: [
      { path: 'goported.com/zod', repository: 'https://example.com' },
      { path: 'goported.com/express' }, { path: 'goported.com/zod' },
      { path: 'goported.com/../foo' }, { path: 'example.com/express' }, null,
    ] }));
    vi.stubGlobal('fetch', fetcher);
    const response = await get();
    expect(await response.json()).toEqual({ modules: ['express', 'zod'] });
    expect(response.headers.get('cache-control')).toContain('s-maxage=300');
    expect(fetcher).toHaveBeenCalledWith('https://repository.goported.com/v1/modules',
      expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }));
  });

  it('ranks numeric tags and prereleases and preserves the proxy’s choice of latest', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('v1.2.0\nv1.10.0\nv1.10.0-rc.2\nv1.10.0-rc.10\nv1.10.0\nv1.02.0\nv1.0.0-03\nbad'))
      .mockResolvedValueOnce(Response.json({ Version: 'v1.10.1-0.20270101000000-abcdef123456', Origin: { URL: 'private' } }));
    vi.stubGlobal('fetch', fetcher);
    const response = await get('?module=express');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      'https://repository.goported.com/goported.com/express/@v/list',
      'https://repository.goported.com/goported.com/express/@latest',
    ]);
    expect(await response.json()).toEqual({
      versions: ['v1.10.1-0.20270101000000-abcdef123456', 'v1.10.0', 'v1.10.0-rc.10', 'v1.10.0-rc.2', 'v1.2.0'],
      latest: 'v1.10.1-0.20270101000000-abcdef123456',
    });
  });

  it('keeps an empty module separate from an unknown module', async () => {
    const missing = () => new Response(null, { status: 404 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('')).mockImplementation(missing));
    expect(await (await get('?module=empty')).json()).toEqual({ versions: [], latest: null });
    expect((await get('?module=unknown')).status).toBe(404);
  });

  it('rejects invalid paths and repeated or oversized parameters before fetching', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    for (const value of ['', 'a&module=b', '../a', 'a%2Fb', 'a'.repeat(64)]) {
      expect((await get('?module=' + value)).status).toBe(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not cache upstream errors or disclose their contents', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('private', { status: 500 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new Error('private')));
    for (let i = 0; i < 3; i++) {
      const response = await get();
      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'repository_unavailable' });
    }
  });
});
