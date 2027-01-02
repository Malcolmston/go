// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { getGraph } from '../../../api/_lib/data';
import { catalogStatsSchema, getCatalogStats } from '../../../app/api/chat/catalogStats';
import { LIBS } from '../../../src/data';
import { ecosystemOf } from '../../../src/libraryOrigins';
import { summarizeCatalog } from '../../../src/askStats';

vi.mock('../../../api/_lib/data', () => ({ getGraph: vi.fn() }));
const libraries = [
  { id: 'express', name: 'express', packageCount: 5, symbolCount: 18 },
  { id: 'axios', name: 'axios', packageCount: 2, symbolCount: 10 },
  { id: 'socket.io', name: 'Socket.IO', packageCount: 2, symbolCount: 0 },
  { id: 'pandas', name: 'pandas', packageCount: 4, symbolCount: 25 },
  { id: 'lodash', name: 'lodash', packageCount: 1 },
];
vi.mocked(getGraph).mockReturnValue({ generatedAt: '', libraries, packages: [], edges: [] });

describe('Ask catalog queries', () => {
  it('uses the same filtered package totals on the server and in local Ask, before the display limit', async () => {
    const input = { metric: 'packages', groupBy: 'library', ecosystem: 'node', limit: 2 } as const;
    const result = await getCatalogStats(input);
    expect(result).toEqual(summarizeCatalog(input, libraries));
    expect(result).toMatchObject({
      source: 'GoPorted package index', ecosystem: 'Node.js', groupCount: 4, total: 10,
      rows: [{ id: 'express', value: 5 }, { id: 'axios', value: 2 }],
    });
  });

  it('deduplicates mixed aliases, reports missing counts and preserves a zero symbol count', async () => {
    const result = await getCatalogStats({
      metric: 'symbols', groupBy: 'library',
      libraries: ['Socket.IO', 'goported.com/socketio', 'Express', 'lodash', 'unknown'],
    });
    expect(result).toMatchObject({
      libraryCount: 2, missingCounts: 1, unmatched: 1, total: 18, groupCount: 2,
      rows: [{ id: 'express', value: 18 }, { id: 'socketio', label: 'Socket.IO', value: 0 }],
    });
  });

  it('aggregates indexed member symbols using each port’s original ecosystem', async () => {
    expect(await getCatalogStats({ metric: 'symbols', groupBy: 'ecosystem' })).toMatchObject({
      total: 53, libraryCount: 4, groupCount: 2,
      rows: [{ label: 'Node.js', value: 28 }, { label: 'Python', value: 25 }],
    });
  });

  it('uses all catalog entries for port counts and never widens an unmatched scope', async () => {
    const metric = 'libraries';
    const groupBy = 'ecosystem';
    const result = await getCatalogStats({ metric, groupBy });
    expect(result.total).toBe(LIBS.length);
    expect(result.rows).toHaveLength(new Set(LIBS.map(ecosystemOf)).size);
    expect((await getCatalogStats({ metric, groupBy, ecosystem: 'missing' })).rows).toEqual([]);
    expect((await getCatalogStats({ metric, groupBy, libraries: ['unknown'] })).rows).toEqual([]);
  });

  it('accepts only bounded structured filters and known metrics', () => {
    for (const invalid of [
      { metric: 'raw' }, { sql: 'select 1' }, { libraries: [] }, { libraries: ['../library'] },
      { libraries: Array(9).fill('axios') }, { limit: 13 }, { limit: 0 }, { limit: 1.1 },
    ]) {
      expect(catalogStatsSchema.safeParse({ metric: 'symbols', groupBy: 'library', ...invalid }).success).toBe(false);
    }
  });

  it.skipIf(!existsSync('api/_data/graph.json'))('agrees with the published package and API indexes', async () => {
    const backend = await vi.importActual<typeof import('../../../api/_lib/data')>('../../../api/_lib/data');
    const graph = backend.getGraph();
    for (const metric of ['packages', 'symbols'] as const) {
      const result = summarizeCatalog({ metric, groupBy: 'library' }, graph.libraries);
      expect(result.groupCount).toBe(LIBS.length);
      expect(result.rows).toHaveLength(Math.min(8, LIBS.length));
      const expected = metric === 'packages' ? graph.packages.length :
        graph.packages.reduce((n, item) => n + (item.symbolCount ?? 0), 0);
      expect(result.total).toBe(expected);
    }
  });
});
