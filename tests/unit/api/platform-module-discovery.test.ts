import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../app/api/module-discovery/[...segments]/route';
const request = (name: string) => GET(new Request('https://goported.com/' + name + '?go-get=1'), {params: Promise.resolve({segments: name.split('/')})});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe('first-party module discovery', () => {
  it('always prioritizes existing GitHub modules', async () => {
    vi.stubEnv('GOPORTED_FIRST_PARTY_GIT', 'true');
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    const res = await request('axios/subpackage');
    expect(res.status).toBe(200); expect(await res.text()).toContain('goported.com/axios git https://github.com/malcolmston/axios'); expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not contact the registry until enabled', async () => {
    vi.stubEnv('GOPORTED_FIRST_PARTY_GIT', 'false');
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    expect((await request('brandnew')).status).toBe(404); expect(fetcher).not.toHaveBeenCalled();
  });
  it('accepts only matching first-party repository records', async () => {
    vi.stubEnv('GOPORTED_FIRST_PARTY_GIT', 'true');
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({name:'brandnew', module:'goported.com/brandnew', gitUrl:'https://git.goported.com/brandnew.git'})).mockResolvedValueOnce(Response.json({name:'brandnew', module:'goported.com/brandnew', gitUrl:'https://other.example/brandnew.git'}));
    vi.stubGlobal('fetch', fetcher);
    const res = await request('brandnew/subpackage');
    expect(res.status).toBe(200); expect(await res.text()).toContain('goported.com/brandnew mod https://registry.goported.com');
    expect(fetcher).toHaveBeenCalledWith('https://git.goported.com/v1/repositories/brandnew', expect.objectContaining({redirect:'error'}));
    expect((await request('brandnew')).status).toBe(404);
  });
});
