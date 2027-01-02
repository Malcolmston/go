// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as route from '../../../app/api/git/route';

const { getCloudflareContext } = vi.hoisted(() => ({ getCloudflareContext: vi.fn() }));
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }));

const hash = 'a'.repeat(40);
const branch = { name: 'refs/heads/main', shortName: 'main', kind: 'branch', hash };
const tag = { name: 'refs/tags/v1', shortName: 'v1', kind: 'tag', hash: 'b'.repeat(40), peeledHash: 'c'.repeat(40) };
const head = { target: branch.name, hash };
const file = { name: 'go.mod', mode: '100644', type: 'blob', size: 8 };
const repo = { listRefs: vi.fn(), readTree: vi.fn(), readFile: vi.fn(), log: vi.fn(), [Symbol.dispose]: vi.fn() };
const get = vi.fn();
const fetchRuns = vi.fn<typeof fetch>();
const run = { repo: 'express', version: 'v0.6.0', sha: hash, state: 'verified', dry: 0, updated: 1798704000000 };
function request(query: Record<string, string> = {}) {
  const params = new URLSearchParams({ repo: 'express', ...query });
  return route.GET(new Request('https://goported.com/api/git?' + params));
}

beforeEach(() => {
  vi.resetAllMocks();
  fetchRuns.mockImplementation(async () => Response.json({ runs: [] }));
  vi.stubGlobal('fetch', fetchRuns);
  getCloudflareContext.mockReturnValue({ env: { HOSTED_GIT: { get } } });
  get.mockResolvedValue(repo);
  repo.listRefs.mockResolvedValue({ head, refs: [branch, tag], cursor: 'next-refs' });
  repo.readTree.mockResolvedValue({ entries: [file] });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('Public Git browser', () => {
  it('exports no mutation handlers and rejects unknown repositories and invalid locations before opening a binding', async () => {
    for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(route).not.toHaveProperty(verb);
    for (const name of ['', 'unknown', 'toString', '__proto__', '../express']) {
      expect((await request({ repo: name })).status).toBe(404);
    }
    const invalid: Record<string, string>[] = [
      { path: '../foo' }, { path: '/src' }, { path: 'src\\test' }, { path: 'a\0b' },
      { view: 'file' }, { view: 'write' }, { ref: 'abc..def' }, { ref: 'refs//test' },
      { offset: '-1' }, { offset: '10000' }, { cursor: 'x'.repeat(2049) },
    ];
    for (const params of invalid) {
      expect((await request(params)).status).toBe(400);
    }
    expect(getCloudflareContext).not.toHaveBeenCalled();
  });

  it('resolves HEAD and lists directories first with only public entry metadata', async () => {
    repo.readTree.mockResolvedValue({ entries: [file, { name: 'src', mode: '40000', type: 'tree' },
      { name: 'vendor', mode: '160000', type: 'gitlink', private: 'omitted' }], cursor: 'next-tree' });
    const response = await request({ cursor: 'page' });
    expect(get).toHaveBeenCalledWith('express');
    expect(repo.readTree).toHaveBeenCalledWith({ ref: hash, path: '', limit: 200, cursor: 'page' });
    expect(await response.json()).toEqual({ ref: branch.name, hash, refs: [branch, {
      name: tag.name, shortName: tag.shortName, kind: 'tag', hash: tag.peeledHash,
    }], entries: [{ name: 'src', type: 'tree' }, { name: 'go.mod', type: 'file', size: 8 },
      { name: 'vendor', type: 'other' }], cursor: 'next-tree', hasMore: true });
    expect(repo[Symbol.dispose]).toHaveBeenCalledOnce();
  });

  it('paginates references, peels annotated tags and resolves only exact ref names', async () => {
    repo.listRefs.mockResolvedValueOnce({ head, refs: [tag] });
    const response = await request({ view: 'refs', cursor: 'next-refs' });
    expect(repo.listRefs).toHaveBeenCalledWith({ limit: 100, cursor: 'next-refs' });
    expect(await response.json()).toMatchObject({ ref: branch.name, hash, refs: [{ hash: tag.peeledHash }], hasMore: false });
    await request({ ref: tag.name });
    expect(repo.readTree).toHaveBeenCalledWith(expect.objectContaining({ ref: tag.peeledHash }));
    expect((await request({ ref: 'refs/tags/v' })).status).toBe(404);
    expect(repo.readTree).toHaveBeenCalledOnce();
  });

  it('returns only UTF-8 text as JSON and resolves nested paths at the selected commit', async () => {
    repo.readFile.mockResolvedValue(new Blob(['<html>\n']));
    const response = await request({ view: 'file', path: 'src/go.mod', ref: hash });
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.json()).toMatchObject({ ref: hash, hash, text: '<html>\n', size: 8 });
    expect(repo.readTree).toHaveBeenCalledWith(expect.objectContaining({ path: 'src', ref: hash }));
    expect(repo.readFile).toHaveBeenCalledWith({ ref: hash, path: 'src/go.mod' });
  });

  it('never reads symlinks, submodules or files with oversized or missing length metadata', async () => {
    for (const mode of ['120000', '160000']) {
      repo.readTree.mockResolvedValueOnce({ entries: [{ ...file, mode }] });
      expect((await request({ view: 'file', path: file.name })).status).toBe(404);
    }
    for (const size of [undefined, -1, 262145]) {
      repo.readTree.mockResolvedValueOnce({ entries: [{ ...file, size }] });
      expect(await (await request({ view: 'file', path: file.name })).json()).toMatchObject({ text: null });
    }
    expect(repo.readFile).not.toHaveBeenCalled();
  });

  it('rejects binary, malformed UTF-8 and unexpectedly large blobs', async () => {
    for (const bytes of [new Uint8Array([0]), new Uint8Array([255]), new Uint8Array(262145)]) {
      repo.readFile.mockResolvedValueOnce(new Blob([bytes]));
      expect(await (await request({ view: 'file', path: file.name })).json()).toMatchObject({ text: null });
    }
  });

  it('returns paged commit summaries without emails or commit bodies', async () => {
    const commit = { hash, message: 'Fix by alice@example.com\nBody', authoredAt: 1700000000,
      author: { name: 'Alice', email: 'alice@example.com' } };
    repo.log.mockResolvedValue(Array(26).fill(commit));
    const result = await (await request({ view: 'commits', offset: '25' })).json();
    expect(repo.log).toHaveBeenCalledWith({ ref: hash, offset: 25, limit: 26 });
    expect(result.hasMore).toBe(true);
    expect(result.hash).toBe(hash);
    expect(result.commits).toHaveLength(25);
    expect(result.commits[0]).toEqual({ hash, message: 'Fix by [redacted]', author: 'Alice', date: '2023-11-14' });
    expect(JSON.stringify(result)).not.toContain('alice@example.com');
  });

  it('resolves a short name to a commit before browsing, even if the branch moves', async () => {
    repo.log.mockResolvedValueOnce([{ hash }]).mockResolvedValueOnce([]);
    const result = await (await request({ ref: 'main' })).json();
    expect(result).toMatchObject({ ref: 'main', hash });
    expect(repo.log).toHaveBeenCalledWith({ ref: 'main', offset: 0, limit: 1 });
    expect(repo.readTree).toHaveBeenCalledWith(expect.objectContaining({ ref: hash }));
    expect((await request({ ref: 'missing' })).status).toBe(404);
    repo.log.mockResolvedValueOnce([]);
    expect((await request({ view: 'refs', ref: 'd'.repeat(40) })).status).toBe(404);
    expect(repo.readTree).toHaveBeenCalledOnce();
  });

  it('groups redacted first-parent activity and confirms PortCI at the peeled tag', async () => {
    const commit = { hash: tag.peeledHash, message: 'Fix by mail@example.com\nBody',
      author: { name: 'Alice <mail@example.com>', email: 'private@example.com' }, authoredAt: 1700000000 };
    repo.log.mockResolvedValue([commit, { ...commit, author: { name: 'Bob' } },
      { ...commit, authoredAt: 1699827200 }]);
    repo.readTree.mockResolvedValue({ entries: [{ ...file, name: 'ci.yml' }] });
    const result = await (await request({ view: 'activity', ref: tag.name })).json();
    expect(result.hash).toBe(tag.peeledHash);
    expect(result.activity).toEqual({
      sampleSize: 3, uniqueAuthors: 2,
      authors: [{ name: 'Alice [redacted]', count: 2 }, { name: 'Bob', count: 1 }],
      dates: [{ date: '2023-11-12', count: 1 }, { date: '2023-11-14', count: 2 }],
      latest: { hash: tag.peeledHash, message: 'Fix by [redacted]', author: 'Alice [redacted]', date: '2023-11-14' },
      ciPath: '.goported/ci.yml',
    });
    expect(JSON.stringify(result)).not.toMatch(/@example\.com|Body/);
    expect(repo.log).toHaveBeenCalledWith({ ref: tag.peeledHash, offset: 0, limit: 100 });
    expect(repo.readTree).toHaveBeenCalledWith({ ref: tag.peeledHash, path: '.goported', limit: 1000 });
    expect(repo.readFile).not.toHaveBeenCalled();
  });

  it('forwards only valid trace pointers and bounded failures with no inline logs', async () => {
    repo.log.mockResolvedValue([]);
    const id = 'aaaaaaaa-0000-1111-2222-bbbbbbbbbbbb';
    fetchRuns.mockResolvedValueOnce(Response.json({ runs: [
      { ...run, id, traced: 1, state: 'failed', error: 'x'.repeat(200), trace: [{ log: 'private' }] },
      { ...run, id: '../other', traced: 1, error: 'private', trace: 'private' },
    ] }));
    const result = await (await request({ view: 'activity' })).json();
    expect(result.runs[0]).toMatchObject({ id, traced: true, error: 'x'.repeat(160) });
    expect(result.runs[1]).not.toHaveProperty('id');
    expect(JSON.stringify(result)).not.toContain('private');
  });

  it('uses the CI binding with a fixed public URL and shares only sanitized repository results', async () => {
    repo.log.mockResolvedValue([]);
    const bound = vi.fn(async (_req: Request) => Response.json({ runs: [
      { ...run, internal: 'hidden' }, { ...run, repo: 'uuid' }, { ...run, sha: 'invalid' },
    ] }));
    getCloudflareContext.mockReturnValue({ env: { HOSTED_GIT: { get }, PORTCI: { fetch: bound } } });
    const first = await (await request({ view: 'activity' })).json();
    expect(first.runs).toEqual([{ sha: hash, version: run.version, label: 'Verified', dry: false, updated: run.updated }]);
    const second = await (await request({ view: 'activity', repo: 'axios' })).json();
    expect(second.runs).toEqual([]);
    expect(bound).toHaveBeenCalledTimes(1);
    expect(fetchRuns).not.toHaveBeenCalled();
    const req = bound.mock.calls[0][0];
    expect(req.url).toBe('https://git.goported.com/ci/runs');
    expect(req.method).toBe('GET');
    expect([...req.headers]).toEqual([]);
  });

  it('prefers the newest PortCI run for this repository and revision over other releases', async () => {
    repo.log.mockResolvedValue([]);
    fetchRuns.mockResolvedValueOnce(Response.json({ runs: [
      { ...run, repo: 'axios', updated: run.updated + 3000 },
      { ...run, sha: tag.peeledHash, updated: run.updated + 2000 },
      { ...run, state: 'failed', updated: run.updated - 1000 },
      run,
    ] }));
    const data = await (await request({ view: 'activity' })).json();
    expect(fetchRuns).toHaveBeenCalledOnce();
    expect(String(fetchRuns.mock.calls[0][0])).toBe('https://git.goported.com/ci/runs');
    expect(data.run).toEqual({ sha: hash, version: run.version, label: 'Verified', dry: false });
  });

  it('keeps the latest release SHA distinct when falling back to a failed dry run', async () => {
    repo.log.mockResolvedValue([]);
    fetchRuns.mockResolvedValueOnce(Response.json({ runs: [
      { ...run, repo: 'axios', updated: run.updated + 1000 },
      { ...run, sha: 'd'.repeat(40), updated: run.updated - 1000 },
      { ...run, sha: tag.peeledHash, version: 'v0.6.1', state: 'failed', dry: 1 },
    ] }));
    const data = await (await request({ view: 'activity' })).json();
    expect(data.hash).toBe(hash);
    expect(data.run).toEqual({ sha: tag.peeledHash, version: 'v0.6.1', label: 'Validation failed', dry: true });
  });

  it('keeps activity available without a run when PortCI cannot provide a result', async () => {
    repo.log.mockResolvedValue([]);
    fetchRuns.mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(Response.json({ runs: [run] }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ runs: [{ ...run, repo: 'axios' }] }));
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await request({ view: 'activity' });
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.activity.sampleSize).toBe(0);
      expect(data).not.toHaveProperty('run');
    }
  });

  it('caps the window at 100 commits and does not page or read configuration contents', async () => {
    const commit = { hash, message: 'Latest', author: { name: 'Alice' }, authoredAt: 1700000000 };
    repo.log.mockResolvedValue([...Array(100).fill(commit), { ...commit, author: { name: 'Out of range' } }]);
    repo.readTree.mockResolvedValue({ entries: [{ ...file, mode: '120000', name: 'ci.yml' }], cursor: 'next' });
    const result = await (await request({ view: 'activity' })).json();
    expect(result.activity).toMatchObject({
      sampleSize: 100, uniqueAuthors: 1, authors: [{ name: 'Alice', count: 100 }],
      dates: [{ date: '2023-11-14', count: 100 }], ciPath: null,
    });
    expect(repo.listRefs).toHaveBeenCalledOnce();
    expect(repo.log).toHaveBeenCalledOnce();
    expect(repo.log).toHaveBeenCalledWith({ ref: hash, offset: 0, limit: 100 });
    expect(repo.readTree).toHaveBeenCalledOnce();
    expect(repo.readFile).not.toHaveBeenCalled();
  });

  it('handles a missing PortCI folder and empty history without inventing activity', async () => {
    repo.log.mockResolvedValue([]);
    repo.readTree.mockResolvedValue(null);
    expect(await (await request({ view: 'activity' })).json()).toMatchObject({
      ref: branch.name, hash,
      activity: { sampleSize: 0, uniqueAuthors: 0, authors: [], dates: [], latest: null, ciPath: null },
    });
  });

  it('sanitizes errors and releases the repository capability even on failure', async () => {
    getCloudflareContext.mockReturnValueOnce({ env: {} });
    expect((await request()).status).toBe(503);
    for (const [code, status] of [['NOT_FOUND', 404], ['INVALID_INPUT', 400], ['RATE_LIMITED', 429], ['INTERNAL_ERROR', 503]]) {
      repo.readTree.mockRejectedValueOnce({ code, message: 'private detail' });
      const result = await request();
      expect(result.status).toBe(status);
      expect(await result.text()).not.toContain('private detail');
    }
    expect(repo[Symbol.dispose]).toHaveBeenCalledTimes(4);
  });
});
