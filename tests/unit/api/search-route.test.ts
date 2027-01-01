// @vitest-environment node
//
// Unit tests for the search route using the build-time symbol corpus.
// The corpus is mocked while the real local ranker is exercised.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Shared spies, created via vi.hoisted so they exist before the (hoisted)
// vi.mock factories reference them.
const { mockGetSymbols } = vi.hoisted(() => ({ mockGetSymbols: vi.fn() }));
vi.mock('../../../api/_lib/data', () => ({ getSymbols: mockGetSymbols }));
import { GET, OPTIONS } from '../../../app/api/search/route';
import {
  MAX_Q_LEN,
  parseKinds,
  parseLibrary,
  parseQuery,
  parseSearchParams,
} from '../../../app/api/search/params';

const bmHit = (over: Record<string, unknown> = {}) => ({
  id: 'x',
  name: 'Marshal',
  kind: 'func',
  packageImportPath: 'encoding/json',
  library: 'json',
  signature: null,
  doc: null,
  anchor: 'sym-Marshal',
  score: 1,
  ...over,
});

beforeEach(() => {
  mockGetSymbols.mockReset().mockReturnValue([bmHit()]);
});
function get(qs: string): Promise<Response> {
  return GET(new Request(`http://x/api/search?${qs}`));
}

describe('parseKinds', () => {
  it('returns [] for null / empty', () => {
    expect(parseKinds(null)).toEqual([]);
    expect(parseKinds('')).toEqual([]);
  });
  it('parses a comma list', () => {
    expect(parseKinds('func,type')).toEqual(['func', 'type']);
  });
  it('ignores invalid entries and lowercases', () => {
    expect(parseKinds('func,bogus,TYPE')).toEqual(['func', 'type']);
  });
  it('de-duplicates (case-insensitive)', () => {
    expect(parseKinds('func,func,FUNC')).toEqual(['func']);
  });
  it('trims whitespace around entries', () => {
    expect(parseKinds(' func , method ')).toEqual(['func', 'method']);
  });
  it('returns [] when all entries are invalid', () => {
    expect(parseKinds('bogus,nope')).toEqual([]);
  });
});

describe('parseQuery', () => {
  it('returns "" for null / non-strings', () => {
    expect(parseQuery(null)).toBe('');
  });
  it('trims surrounding whitespace', () => {
    expect(parseQuery('  marshal  ')).toBe('marshal');
  });
  it('caps the query at MAX_Q_LEN so BM25 term work stays bounded', () => {
    expect(parseQuery('a'.repeat(5_000))).toHaveLength(MAX_Q_LEN);
  });
});

describe('parseLibrary', () => {
  it('returns "" for null / empty / whitespace', () => {
    expect(parseLibrary(null)).toBe('');
    expect(parseLibrary('')).toBe('');
    expect(parseLibrary('   ')).toBe('');
  });
  it('accepts well-formed library slugs and lowercases them', () => {
    expect(parseLibrary('express')).toBe('express');
    expect(parseLibrary('socket.io')).toBe('socket.io');
    expect(parseLibrary('  Express  ')).toBe('express');
    expect(parseLibrary('next-mdx_2')).toBe('next-mdx_2');
  });
  it('drops values that are not library ids', () => {
    // Nothing caller-controlled may reach the Upstash metadata filter builder.
    for (const bad of [
      '../../etc/passwd',
      'express" OR "1"="1',
      'a b',
      '@metadata.kind',
      '{"$ne":null}',
      '-leading-dash',
      'x'.repeat(65),
    ]) {
      expect(parseLibrary(bad)).toBe('');
    }
  });
});

describe('parseSearchParams', () => {
  it('never throws — every field falls back to a bounded default', () => {
    const p = new URLSearchParams('q=%20hi%20&first=-3&library=NOT VALID&kind=bogus');
    expect(parseSearchParams(p)).toEqual({ q: 'hi', first: 20, library: '', kinds: [] });
  });
  it('parses a fully-specified request', () => {
    const p = new URLSearchParams('q=marshal&first=5&library=express&kind=func,TYPE');
    expect(parseSearchParams(p)).toEqual({
      q: 'marshal',
      first: 5,
      library: 'express',
      kinds: ['func', 'type'],
    });
  });
  it('defaults an entirely empty query string', () => {
    expect(parseSearchParams(new URLSearchParams())).toEqual({
      q: '',
      first: 20,
      library: '',
      kinds: [],
    });
  });
});

describe('OPTIONS', () => {
  it('returns 204 with CORS headers', async () => {
    const res = await OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('GET');
  });
});

describe('GET', () => {
  it('short-circuits an empty query without reading the corpus', async () => {
    const body = await (await get('q=')).json();
    expect(body).toMatchObject({ hits: [], backend: 'memory', total: 0, reranked: false, matchedTerms: [] });
    expect(mockGetSymbols).not.toHaveBeenCalled();
  });
  it('uses the local corpus regardless of stale service configuration', async () => {
    const body = await (await get('q=marshal')).json();
    expect(body).toMatchObject({ backend: 'memory', total: 1, reranked: false });
    expect(body.hits[0].name).toBe('Marshal');
  });
  it('finds newly deployed library symbols directly in the bundled corpus', async () => {
    mockGetSymbols.mockReturnValue([bmHit({ library: 'uuid', name: 'UUID', kind: 'type', packageImportPath: 'github.com/malcolmston/uuid' })]);
    const body = await (await get('q=uuid&library=uuid')).json();
    expect(body).toMatchObject({ backend: 'memory', total: 1, reranked: false });
    expect(body.hits[0]).toMatchObject({ library: 'uuid', name: 'UUID' });
  });
  it('scopes before limiting results, even when many global results match', async () => {
    mockGetSymbols.mockReturnValue([
      ...Array.from({ length: 200 }, (_, i) => bmHit({ id: 'other' + i, library: 'other' })),
      bmHit({ id: 'scoped', library: 'json', kind: 'func' }),
      bmHit({ id: 'wrong-kind', library: 'json', kind: 'type' }),
    ]);
    const body = await (await get('q=marshal&first=1&library=json&kind=func')).json();
    expect(body.hits.map((h: { id: string }) => h.id)).toEqual(['scoped']);
  });
  it('reports matched terms via the shared tokenizer', async () => {
    expect((await (await get('q=ReadFile')).json()).matchedTerms).toEqual(['readfile', 'read', 'file']);
  });
  it('clamps first and exposes a cacheable response', async () => {
    mockGetSymbols.mockReturnValue(Array.from({ length: 120 }, (_, i) => bmHit({ id: 's' + i })));
    const res = await get('q=marshal&first=9999');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=300');
    expect((await res.json()).total).toBe(100);
  });
  it('returns a sanitized 503 when the corpus cannot be loaded', async () => {
    mockGetSymbols.mockImplementation(() => { throw new Error('private path'); });
    const res = await get('q=marshal');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: 'search_unavailable', hits: [], total: 0 });
  });
});
