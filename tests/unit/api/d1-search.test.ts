// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchBackend, searchDocumentation } from '../../../api/_lib/search';

const f = vi.hoisted(() => ({
  db: vi.fn(), bind: vi.fn(), all: vi.fn(), corpus: vi.fn(), context: vi.fn(),
}));
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: f.context }));
vi.mock('../../../api/_lib/data', () => ({
  getSymbols: f.corpus, readDataJson: () => ({ table: 'docs_fts_123456abcdef', count: 1 }),
}));
const symbol = {
  id: 'test', library: 'express', kind: 'method', name: 'Application.Listen',
  packageImportPath: 'goported.com/express', anchor: 'sym-Application.Listen', score: 2,
};
beforeEach(() => {
  vi.clearAllMocks();
  f.context.mockReturnValue({ env: { DOCS_SEARCH: { prepare: f.db } } });
  f.db.mockReturnValue({ bind: f.bind });
  f.bind.mockReturnValue({ all: f.all });
  f.all.mockResolvedValue({ success: true, results: [symbol] });
  f.corpus.mockReturnValue([symbol]);
});

describe('D1 documentation search', () => {
  it('binds FTS terms, library, kinds and limit, and avoids reading the local corpus on a hit', async () => {
    const result = await searchDocumentation('Application.Listen', 8, { library: 'express', kinds: ['method', 'func'] });
    expect(result).toEqual({ backend: 'd1', hits: [symbol] });
    const sql = f.db.mock.calls[0][0];
    expect(sql).toContain('docs_fts_123456abcdef MATCH ? AND library = ? AND kind IN (?,?)');
    expect(sql).not.toContain('Application.Listen');
    expect(f.bind).toHaveBeenCalledWith('"application"* AND "listen"*', 'express', 'method', 'func', 'Application.Listen', 8);
    expect(f.corpus).not.toHaveBeenCalled();
  });

  it('keeps FTS punctuation out of the expression and skips empty queries', async () => {
    await searchDocumentation('', 1, {});
    expect(f.db).not.toHaveBeenCalled();
    await searchDocumentation('name:Read* "OR" ()', 1, {});
    expect(f.bind.mock.calls[0][0]).toBe('"name"* AND "read"* AND "or"');
  });

  it('checks the last indexed row and reports memory on D1 failure', async () => {
    expect(await searchBackend()).toBe('d1');
    expect(f.bind).toHaveBeenCalledWith(1);
    f.all.mockRejectedValueOnce(new Error('temporary'));
    expect(await searchBackend()).toBe('memory');
  });

  it('keeps typo tolerance and filters during an outage or an empty FTS result', async () => {
    f.all.mockResolvedValueOnce({ success: true, results: [] });
    expect((await searchDocumentation('Lisen', 5, { library: 'express' })).hits[0]?.id).toBe('test');
    f.all.mockRejectedValueOnce(new Error('offline'));
    expect(await searchDocumentation('Listen', 5, { library: 'axios' })).toEqual({ backend: 'memory', hits: [] });
  });
});
