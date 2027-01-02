// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { LIBS } from '../../../src/data';
import type { Graph } from '../../../api/_lib/data';
import { getGraph } from '../../../api/_lib/data';
import { catalogContext, findLibraries, getConnections, symbolLink } from '../../../app/api/chat/catalog';

vi.mock('../../../api/_lib/data', () => ({ getGraph: vi.fn() }));

const root = 'goported.com/';
const pkg = (key: string) => ({
  id: root + key, importPath: root + key, library: key.split('/')[0],
  name: key.split('/').at(-1)!, symbolCount: 1,
});
const edge = (from: string, to: string, kind: string) => ({ source: root + from, target: root + to, kind });
const graph: Graph = {
  generatedAt: '',
  libraries: [
    { id: 'express', name: 'Express', packageCount: 2, symbolCount: 2 },
    { id: 'morgan', name: 'morgan', packageCount: 1, symbolCount: 1 },
    { id: 'axios', name: 'axios', packageCount: 1, symbolCount: 1 },
    { id: 'd3', name: 'D3', packageCount: 2, symbolCount: 2 },
  ],
  packages: ['express', 'express/router', 'morgan', 'axios', 'd3/scale', 'd3/color'].map(pkg),
  edges: [
    edge('express/router', 'express', 'same-library'),
    edge('express/router', 'express', 'import'),
    edge('express/router', 'express', 'reference'),
    edge('express', 'morgan', 'shared-upstream'),
    edge('morgan', 'express', 'shared-upstream'),
    edge('express', 'missing', 'import'),
    edge('express', 'express', 'reference'),
  ],
};
vi.mocked(getGraph).mockReturnValue(graph);

describe('catalog help', () => {
  it('resolves every published library by id and full module path', () => {
    for (const lib of LIBS) {
      expect(findLibraries(lib.id)[0]?.library, lib.id).toBe(lib.id);
      expect(findLibraries(lib.pkg)[0]?.library, lib.pkg).toBe(lib.id);
    }
  });

  it('selects a task or named port and links to local docs and examples', () => {
    expect(findLibraries('goported.com/express')[0]).toMatchObject({
      name: 'Express', origin: 'Node.js', packageCount: 2, symbolCount: 2,
      url: '/lib/express', graphUrl: '/explore?library=express', exampleUrl: '/lib/express#examples',
    });
    expect(findLibraries('real-time WebSockets')[0].library).toBe('socketio');
    expect(findLibraries('Python')[0].origin).toBe('Python');
    expect(findLibraries('no_such_module_xyz')).toEqual([]);
    expect(findLibraries('')).toEqual([]);
  });

  it('includes dynamic counts and never copies arbitrary question fragments into system context', () => {
    const context = catalogContext('Express / private-sample-name');
    expect(JSON.parse(context)).toMatchObject({ packages: 6, symbols: 6 });
    expect(context).not.toContain('private-sample-name');
    expect(context.length).toBeLessThan(3000);
  });

  it('grounds a named package pair even before the model requests a graph tool', () => {
    const data = JSON.parse(catalogContext('How are Express and Morgan connected?'));
    expect(data.matches.map((m: { upstream: string }) => m.upstream)).toEqual(
      expect.arrayContaining(['expressjs/express', 'expressjs/morgan']),
    );
    expect(data.connection.path[0].evidence).toContain('expressjs/express and expressjs/morgan are separate repositories owned by expressjs');
    expect(data.connection).toMatchObject({
      from: root + 'express', hops: 1, path: [{ package: root + 'morgan', kind: 'shared-upstream' }],
    });
  });

  it('preserves the package identity of same-named symbols and encodes Markdown punctuation', () => {
    expect(symbolLink('express', 'goported.com/express/router', 'sym-New')).toBe('/lib/express#doc/goported.com%2Fexpress%2Frouter/sym-New');
    expect(symbolLink('socket.io', 'goported.com/socketio', 'sym-New()')).toBe('/lib/socketio#doc/goported.com%2Fsocketio/sym-New%28%29');
  });
});

describe('package graph answers', () => {
  it('counts distinct neighbors separately from each kind of directed connection', () => {
    const result = getConnections('Express', 'goported.com/express/router');
    expect(result).toMatchObject({
      found: true, counts: {
        imports: 0, importedBy: 1, references: 0, referencedBy: 1, sameLibrary: 1, sharedUpstream: 1,
        reachable: 2, neighbors: 2,
      },
      hops: 1, path: [{ kind: 'import', direction: 'in', package: root + 'express/router' }],
    });
    if (result.found) expect(result.neighbors).toHaveLength(2);
  });

  it('annotates each hop and never presents common ownership as an import', () => {
    const result = getConnections('express/router', 'morgan');
    expect(result).toMatchObject({
      found: true, hops: 2, counts: { imports: 1, importedBy: 0, reachable: 2 },
      path: [
        { kind: 'import', direction: 'out', package: root + 'express' },
        { kind: 'shared-upstream', package: root + 'morgan', url: '/lib/morgan#doc/goported.com%2Fmorgan' },
      ],
    });
  });

  it('distinguishes zero hops, unreachable, ambiguous, and missing nodes', () => {
    expect(getConnections('express', 'express')).toMatchObject({ hops: 0, path: [] });
    expect(getConnections('express', 'axios')).toMatchObject({ found: true, hops: null, path: null });
    expect(getConnections('express', 'not-real')).toMatchObject({ found: false, missing: 'target', candidates: [] });
    expect(getConnections('d3')).toMatchObject({ found: false, candidates: [
      { package: root + 'd3/scale' }, { package: root + 'd3/color' },
    ] });
  });

  it('bounds the sample without undercounting larger libraries', () => {
    const keys = Array.from({ length: 16 }, (_, index) => 'express/test' + index);
    vi.mocked(getGraph).mockReturnValueOnce({
      ...graph, packages: [pkg('express'), ...keys.map(pkg)],
      edges: keys.map(key => edge(key, 'express', 'import')),
    });
    const result = getConnections('express');
    expect(result).toMatchObject({ counts: { neighbors: 16, importedBy: 16, reachable: 16 } });
    if (result.found) expect(result.neighbors).toHaveLength(10);
  });
});

// The deployment build generates these assets. Local unit-only checkouts can run
// the fixture-based tests above before generating them.
it.skipIf(!existsSync('api/_data/graph.json'))('agrees with every package in the deployment graph', async () => {
  const { getGraph: readGraph } = await vi.importActual<typeof import('../../../api/_lib/data')>('../../../api/_lib/data');
  const published = readGraph();
  expect(published.packages.length).toBeGreaterThan(0);
  vi.mocked(getGraph).mockReturnValue(published);
  try {
    const ids = new Set(LIBS.map(l => l.id));
    for (const node of published.packages) {
      const result = getConnections(node.importPath);
      if (!result.found) throw new Error('Failed to resolve ' + node.importPath);
      expect(ids.has(result.library), result.library).toBe(true);
      expect(result.package).toBe(node.importPath);
      expect(result.counts.neighbors).toBeLessThanOrEqual(result.counts.reachable);
      expect(result.neighbors.every(hit => ids.has(hit.library))).toBe(true);
    }
  } finally {
    vi.mocked(getGraph).mockReturnValue(graph);
  }
});

it('grounds a single package lookup in directed import edges without including unrelated owners', () => {
  const data = JSON.parse(catalogContext('What dependencies does goported.com/express have?'));
  expect(data.connection).toMatchObject({
    from: 'goported.com/express', imports: 0, importedBy: 1,
    directImports: [], importerSample: ['goported.com/express/router'],
  });
  expect(JSON.parse(catalogContext('Previous package lookup: goported.com/express/router (imports). Explain them')).connection)
    .toMatchObject({ imports: 1, directImports: ['goported.com/express'] });
});
