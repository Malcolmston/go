// Only the website's published library catalog and generated package index are
// used here. The chat tools and quick answers can share the same links and counts.
import { getGraph } from '../../../api/_lib/data';
import { LIBS } from '../../../src/data';
import { namedLibrary } from '../../../src/askIndex';
import { libraryGuides } from '../../../src/libraryGuides';
import { ecosystemOf } from '../../../src/libraryOrigins';

import { encodePathPart, repositoryId, traceConnections, packageNeighborhood } from '../../../src/askConnections';
export { encodePathPart, librarySlug, repositoryId, symbolLink } from '../../../src/askConnections';

function terms(value: string) {
  return value.toLowerCase().replace(/web[ -]?sockets?/g, 'websocket')
    .split(/[^a-z0-9]+/).filter(Boolean);
}

const catalog = LIBS.map(lib => {
  const guide = libraryGuides[lib.id];
  const origin = ecosystemOf(lib);
  const description = guide?.summary || lib.tagline;
  const names = [lib.id, lib.name, guide?.original || ''].map(s => s.toLowerCase()).filter(Boolean);
  const tags = new Set(terms([origin, lib.tagline, ...lib.tags].join(' ')));
  return { lib, origin, description, names, tags, words: new Set(terms(description)), goNote: guide?.goNote };
});

const common = new Set(terms('a the in and or for it do i can with use using need want to of my on how what where why is are this which choose should would me please get an example library libraries port ports goported com go no such module modules'));

export function findLibraries(query: string) {
  const text = query.slice(0, 200).trim().toLowerCase();
  const tokens = [...new Set(terms(text))].filter(t => t.length > 1 && !common.has(t));
  if (!text) return [];
  const graph = getGraph();
  return catalog.map(item => {
    const { lib, names, tags, words, origin } = item;
    // A name or import path should win over an incidental mention in another guide.
    const exact = names.includes(text) || text === lib.pkg || text === origin.toLowerCase();
    const named = names.some(name => tokens.includes(name) || (/[^a-z0-9]/.test(name) && text.includes(name)));
    const score = tokens.reduce((n, token) => n + (tags.has(token) ? 4 : words.has(token) ? 2 : 0),
      exact ? 1000 : named ? 100 : 0);
    return { ...item, score };
  }).filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score || a.lib.id.localeCompare(b.lib.id))
    .slice(0, 5)
    .map(({ lib, description, goNote, origin }) => {
      const entry = graph.libraries.find(item => item.id === repositoryId(lib.id));
      const url = '/lib/' + encodePathPart(lib.id);
      return {
        kind: 'library' as const, library: lib.id, name: lib.name, package: lib.pkg,
        origin, upstream: lib.node, description, goNote,
        packageCount: entry?.packageCount ?? null, symbolCount: entry?.symbolCount ?? null,
        url, exampleUrl: url + '#examples', graphUrl: '/explore?library=' + encodePathPart(lib.id),
      };
    });
}

export function getConnections(packagePath: string, target?: string) {
  return traceConnections(getGraph(), packagePath, target);
}

// Compact facts for the first model turn, including deployments where the
// model answers without a tool call. Never splice the caller's words into the
// system prompt. Only fields from published catalog entries are included.
export function catalogContext(question: string, pair?: string[]) {
  const graph = getGraph();
  const totals = graph.packages.length ? {
    packages: graph.packages.length, edges: graph.edges.length,
    symbols: graph.libraries.every(l => typeof l.symbolCount === 'number')
      ? graph.libraries.reduce((sum, lib) => sum + (lib.symbolCount ?? 0), 0) : null,
  } : {};
  const matches = findLibraries(question).slice(0, 3);
  const origins: Record<string, number> = {};
  for (const { origin } of catalog) origins[origin] = (origins[origin] ?? 0) + 1;
  pair ??= namedPackagePair(question, matches);
  let connection;
  if (pair) {
    const details = getConnections(pair[0], pair[1]);
    if (details.found) {
      const { package: from, target, counts, hops, path, pathTruncated } = details;
      connection = { from, target, counts, hops, path, pathTruncated };
    }
  }
  if (!pair && /\b(?:imports?|dependencies|depends?|uses?|importers?|dependents?|graph|package lookup)\b/i.test(question)) {
    // Read actual records for dependency follow-ups. The prompt never includes
    // raw path fragments or arbitrary descriptions from conversation history.
    const requested = question.match(/\bgoported\.com\/[\w./-]+/i)?.[0].replace(/\.+$/, '');
    const path = requested || namedLibrary(question)?.pkg;
    const pkg = path && graph.packages.find(p => p.importPath === path);
    if (pkg) {
      const groups = packageNeighborhood(graph, pkg.importPath);
      if (groups) {
        connection = {
          from: pkg.importPath, imports: groups.imports.length, importedBy: groups.importers.length,
          directImports: groups.imports.slice(0, 12).map(edge => edge.package),
          importerSample: groups.importers.slice(0, 4).map(edge => edge.package),
          scope: 'Direct imports between indexed GoPorted packages only. Other imports are not indexed.',
        };
      }
    }
  }
  return JSON.stringify({ libraries: LIBS.length, origins, ...totals, matches, connection });
}

// Some models supply only the first package when the question asks for a
// path. Complete that lookup only for a unique pair named in this turn.
export function namedPackagePair(question: string, matches?: ReturnType<typeof findLibraries>) {
  if (!/\b(connect\w*|related|relationships?|graph|paths?)\b/i.test(question)) return;
  const tokens = new Set(terms(question));
  const named = (matches ?? findLibraries(question))
    .filter(item => tokens.has(item.library) || tokens.has(item.name.toLowerCase()));
  if (named.length !== 2) return;
  const text = question.toLowerCase();
  return named.sort((a, b) => text.indexOf(a.library) - text.indexOf(b.library)).map(item => item.package);
}
