import { describe, expect, it } from 'vitest';
import { GET } from '../../app/api/module-discovery/[...segments]/route';
import modules from '../../app/api/module-discovery/modules.json';
import { LIBS } from '../../src/data';

describe('GoPorted module discovery', () => {
  it('covers every catalog module and its nested package paths', async () => {
    expect(Object.keys(modules).sort()).toEqual(LIBS.map(lib => lib.id).sort());
    for (const [id, repo] of Object.entries(modules)) {
      for (const segments of [[id], [id, 'subpackage']]) {
        const response = await GET(new Request('https://goported.com/' + segments.join('/') + '?go-get=1'), { params: Promise.resolve({ segments }) });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain(`goported.com/${id} git ${repo}`);
      }
    }
  });
  it('rejects unknown module roots', async () => {
    for (const id of ['unknown-module', '__proto__']) {
      const response = await GET(new Request('https://goported.com/' + id + '?go-get=1'), { params: Promise.resolve({ segments: [id] }) });
      expect(response.status).toBe(404);
    }
  });
});
