import { describe, expect, it } from 'vitest';
import { docsLink, matchesFor, namedLibrary, rootPackage, shortcut } from '../../src/askIndex';
import { traceConnections } from '../../src/askConnections';
import type { GraphData } from '../../src/api/graph';
import { LIBS } from '../../src/data';

const graph: GraphData = {
  generatedAt: '', libraries: [],
  packages: ['a/sub', 'a', 'b', 'c', 'd', 'e'].map(name => ({
    name, id: 'goported.com/' + name, library: name.split('/')[0], importPath: 'goported.com/' + name, symbolCount: 1, synopsis: '',
  })),
  edges: [
    { source: 'a', target: 'a/sub', kind: 'same-library', weight: 1 },
    { source: 'a', target: 'b', kind: 'shared-upstream', weight: 1 },
    { source: 'b', target: 'a', kind: 'import', weight: 1 },
    { source: 'a', target: 'c', kind: 'import', weight: 1 },
    { source: 'd', target: 'a', kind: 'reference', weight: 1 },
    { source: 'a', target: 'e', kind: 'shared-upstream', weight: 1 },
  ].map(edge => ({ ...edge, source: 'goported.com/' + edge.source, target: 'goported.com/' + edge.target })) as GraphData['edges'],
};

describe('Ask catalog and graph navigation', () => {
  it('ranks exact names and paths above incidental matches, and supports task queries', () => {
    expect(matchesFor('')).toHaveLength(LIBS.length);
    expect(matchesFor('goported.com/express')[0].id).toBe('express');
    expect(matchesFor('CSV parsing').some(lib => lib.tags.join(' ').includes('CSV'))).toBe(true);
    expect(matchesFor('xxyyzz')).toEqual([]);
    expect(namedLibrary('Examples for React CLI')?.id).toBe('reactcli');
    expect(docsLink('socket.io', 'goported.com/socket.io')).toBe('/lib/socketio#doc/goported.com%2Fsocket.io');
  });

  it('resolves each catalog entry by module', () => {
    const misses = LIBS.filter(lib => matchesFor(lib.pkg)[0]?.id !== lib.id).map(lib => lib.id);
    expect(misses).toEqual([]);
  });

  it('deduplicates graph neighbors, keeping the strongest relation and its direction', () => {
    const root = rootPackage(graph, 'a')!;
    expect(root.id).toBe('goported.com/a');
    const result = traceConnections(graph, root.importPath);
    expect(result.found && result.neighbors.map(link => [link.name, link.kind, link.direction])).toEqual([
      ['c', 'import', 'out'], ['b', 'import', 'in'], ['d', 'reference', 'in'],
      ['e', 'shared-upstream', 'out'], ['a/sub', 'same-library', 'out'],
    ]);
    expect(rootPackage(graph, 'missing')).toBeUndefined();
  });

  it('routes simple requests locally while leaving comparisons and coding in chat', () => {
    const express = namedLibrary('Express');
    expect(shortcut('/repo express')).toMatchObject({ mode: 'repository', lib: express });
    expect(shortcut('Show the Express repository')).toMatchObject({ mode: 'repository', lib: express });
    expect(shortcut('/graph express -> morgan')).toMatchObject({ mode: 'connections', query: 'express -> morgan' });
    expect(shortcut('Chart libraries by ecosystem')).toMatchObject({ mode: 'chart' });
    expect(shortcut('Chart the top 5 libraries by API symbols and explain them')).toBeNull();
    expect(shortcut('Show the Express repository and explain the API')).toBeNull();
    expect(shortcut('Show the Express graph and explain each hop')).toBeNull();
    expect(shortcut('What does Express import?')).toMatchObject({ mode: 'connections', lib: express });
    expect(shortcut('Show me security issues for Express')).toMatchObject({ mode: 'security', lib: express });
    expect(shortcut('Open the releases page')).toMatchObject({ mode: 'navigate' });
    expect(shortcut('Search docs for Listen')).toMatchObject({ mode: 'docs', query: 'Listen' });
    expect(shortcut('Find a library for CSV parsing')).toMatchObject({ mode: 'find', query: 'CSV parsing' });
    expect(shortcut('/examples', express)).toMatchObject({ mode: 'examples', lib: express });
    expect(shortcut('How do I write middleware using Express?')).toBeNull();
    expect(shortcut('How are Express and Morgan connected?')).toBeNull();
    expect(shortcut('Please explain my code\n// security')).toBeNull();
  });
});
