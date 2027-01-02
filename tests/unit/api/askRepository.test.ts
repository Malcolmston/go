// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRepository } from '../../../app/api/chat/repository';
import modules from '../../../app/api/module-discovery/modules.json';
import { LIBS } from '../../../src/data';

vi.mock('../../../api/_lib/data', () => ({
  getGraph: () => ({ libraries: [{ id: 'socket.io', packageCount: 2, symbolCount: 40 }] }),
}));

afterEach(() => vi.unstubAllGlobals());

describe('Ask repository tool', () => {
  it('reads a single release record by catalog path and returns only public fields', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({
      Version: 'v1.2.3-rc.1', Origin: { URL: 'not-for-display' },
    }));
    vi.stubGlobal('fetch', fetcher);
    const result = await getRepository({ library: 'Socket.IO' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('https://repository.goported.com/goported.com/socketio/@latest',
      expect.objectContaining({ signal: expect.any(AbortSignal), redirect: 'error' }));
    expect(result).toMatchObject({
      found: true, library: 'socketio', module: 'goported.com/socketio', latest: 'v1.2.3-rc.1',
      packageCount: 2, symbolCount: 40, moduleUrl: '/repository#module-socketio',
      gitUrl: '/git#repo-socketio', url: '/lib/socketio', install: 'go get goported.com/socketio@v1.2.3-rc.1',
    });
    expect(JSON.stringify(result)).not.toContain('not-for-display');
  });

  it('uses the hosted Git paths for every catalog module even when releases are offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    for (const lib of LIBS) {
      expect(await getRepository({ library: lib.pkg }), lib.id).toMatchObject({
        found: true, library: lib.id, clone: 'git clone ' + modules[lib.id as keyof typeof modules],
        install: null, latest: null,
      });
    }
  });

  it('distinguishes command installation and recognizes pseudo-versions', async () => {
    const tag = 'v0.0.0-20270101000000-abcdef123456';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ Version: tag })));
    expect(await getRepository({ library: ' React CLI ' })).toMatchObject({
      library: 'reactcli', install: 'go install goported.com/reactcli@' + tag,
      packageCount: null, symbolCount: null,
    });
  });

  it('never constructs a request from a missing or noncatalog value', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    for (const library of ['', 'no-such-library', 'https://example.org/express', 'express/other', '../express', 'express?x']) {
      expect(await getRepository({ library })).toEqual({ found: false });
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('retains local links without building a command from an invalid, oversized, or failed response', async () => {
    for (const response of [
      new Response('offline', { status: 503 }), new Response('{'),
      Response.json({ Version: 'v1.0.0', extra: 'x'.repeat(8192) }), Response.json({ Version: 'v1.0.0-01' }),
      Response.json({ Version: 'v0.3.2\nsomething' }), Response.json({ Version: 'v0.1.3;other' }),
    ]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
      expect(await getRepository({ library: 'express' })).toMatchObject({
        found: true, gitUrl: '/git#repo-express', install: null, latest: null,
      });
    }
  });
});
