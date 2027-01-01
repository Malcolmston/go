// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
function request(query: Record<string, string> = {}) {
  const params = new URLSearchParams({ repo: 'express', ...query });
  return route.GET(new Request('https://goported.com/api/git?' + params));
}

beforeEach(() => {
  vi.resetAllMocks();
  getCloudflareContext.mockReturnValue({ env: { HOSTED_GIT: { get } } });
  get.mockResolvedValue(repo);
  repo.listRefs.mockResolvedValue({ head, refs: [branch, tag], cursor: 'next-refs' });
  repo.readTree.mockResolvedValue({ entries: [file] });
});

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
    expect(await response.json()).toEqual({ ref: branch.name, refs: [branch, {
      name: tag.name, shortName: tag.shortName, kind: 'tag', hash: tag.peeledHash,
    }], entries: [{ name: 'src', type: 'tree' }, { name: 'go.mod', type: 'file', size: 8 },
      { name: 'vendor', type: 'other' }], cursor: 'next-tree', hasMore: true });
    expect(repo[Symbol.dispose]).toHaveBeenCalledOnce();
  });

  it('paginates references, peels annotated tags and resolves only exact ref names', async () => {
    repo.listRefs.mockResolvedValueOnce({ head, refs: [tag] });
    const response = await request({ view: 'refs', cursor: 'next-refs' });
    expect(repo.listRefs).toHaveBeenCalledWith({ limit: 100, cursor: 'next-refs' });
    expect(await response.json()).toMatchObject({ ref: branch.name, refs: [{ hash: tag.peeledHash }], hasMore: false });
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
    expect(await response.json()).toMatchObject({ ref: hash, text: '<html>\n', size: 8 });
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
    expect(result.commits).toHaveLength(25);
    expect(result.commits[0]).toEqual({ hash, message: 'Fix by [redacted]', author: 'Alice', date: '2023-11-14' });
    expect(JSON.stringify(result)).not.toContain('alice@example.com');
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
