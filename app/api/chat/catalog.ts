// Only the website's published library catalog and generated package index are
// used here. The chat tools and quick answers can share the same links and counts.
import { getGraph, type Graph, type GraphPackage } from '../../../api/_lib/data';
import { LIBS } from '../../../src/data';
import { libraryGuides } from '../../../src/libraryGuides';
import { ecosystemOf } from '../../../src/libraryOrigins';

export function encodePathPart(value: string) {
  // Parentheses end Markdown links even when encodeURIComponent leaves them alone.
  return encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

// The generated index uses repository names. The website uses catalog slugs.
export function librarySlug(value: string) {
  const id = value.trim().toLowerCase();
  return id === 'socket.io' ? 'socketio' : id;
}

export function repositoryId(value: string) {
  const id = librarySlug(value.replace(/^goported\.com\//i, ''));
  return id === 'socketio' ? 'socket.io' : id;
}

export function symbolLink(library: string, packagePath: string, anchor?: string | null) {
  const page = '/lib/' + encodePathPart(librarySlug(library));
  if (!packagePath) return anchor ? page + '#' + encodePathPart(anchor) : page;
  return page + '#doc/' + encodePathPart(packagePath) + (anchor ? '/' + encodePathPart(anchor) : '');
}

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

function packageHit(node: GraphPackage) {
  return {
    library: librarySlug(node.library), package: node.importPath, name: node.name,
    symbolCount: node.symbolCount ?? null,
    url: symbolLink(node.library, node.importPath),
    graphUrl: '/explore?package=' + encodePathPart(node.importPath),
  };
}

type Link = { node: GraphPackage; kind: string; direction: 'in' | 'out' };
const kinds = ['import', 'reference', 'shared-upstream', 'same-library'];

function indexGraph(graph: Graph) {
  const packages = new Map(graph.packages.map(p => [p.id, p]));
  const adjacent = new Map<string, Link[]>();
  for (const node of graph.packages) adjacent.set(node.id, []);
  for (const edge of graph.edges) {
    const source = packages.get(edge.source);
    const target = packages.get(edge.target);
    if (!source || !target || source === target || !kinds.includes(edge.kind)) continue;
    adjacent.get(source.id)!.push({ node: target, kind: edge.kind, direction: 'out' });
    adjacent.get(target.id)!.push({ node: source, kind: edge.kind, direction: 'in' });
  }
  // Where multiple relationships join the same packages, show imports first.
  for (const links of adjacent.values()) {
    links.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      b.direction.localeCompare(a.direction) || a.node.id.localeCompare(b.node.id));
  }
  return { packages, adjacent };
}

const cache = new WeakMap<Graph, ReturnType<typeof indexGraph>>();

function resolvePackage(graph: Graph, packages: Map<string, GraphPackage>, value: string) {
  const key = value.trim().slice(0, 200).replace(/^goported\.com\//i, '').replace(/^socket\.io(?=\/|$)/i, 'socketio');
  if (!key) return { candidates: [] };
  const exact = packages.get('goported.com/' + key) ?? packages.get('goported.com/' + key.toLowerCase());
  if (exact) return { node: exact };
  const matches = graph.packages.filter(p => p.library === repositoryId(key) ||
    p.importPath.endsWith('/' + key) || p.name === key);
  return matches.length === 1 ? { node: matches[0] } : { candidates: matches.slice(0, 6).map(packageHit) };
}

function linkedPackage({ node, kind, direction }: Link) {
  return { ...packageHit(node), kind, direction };
}

// Like Explore, shortest paths walk in either direction. Preserve each edge's
// actual direction so a shared upstream or a reverse hop never becomes an import.
function traverse(adjacent: Map<string, Link[]>, start: GraphPackage, target?: GraphPackage) {
  const queue = [start];
  const parents = new Map<string, { from: string; link: Link }>();
  for (const pkg of queue) {
    for (const link of adjacent.get(pkg.id) ?? []) {
      if (link.node === start || parents.has(link.node.id)) continue;
      parents.set(link.node.id, { from: pkg.id, link });
      queue.push(link.node);
    }
  }
  const reachable = parents.size;
  if (!target) return { reachable };
  if (target !== start && !parents.has(target.id)) return { reachable, hops: null, path: null };
  const route = [];
  for (let id = target.id; id !== start.id;) {
    const { from, link } = parents.get(id)!;
    route.push(linkedPackage(link));
    id = from;
  }
  route.reverse();
  return { reachable, hops: route.length, path: route.slice(0, 10), pathTruncated: route.length > 10 };
}

export function getConnections(packagePath: string, target?: string) {
  const graph = getGraph();
  let index = cache.get(graph);
  if (!index) {
    index = indexGraph(graph);
    cache.set(graph, index);
  }
  const start = resolvePackage(graph, index.packages, packagePath);
  const end = target?.trim() ? resolvePackage(graph, index.packages, target) : undefined;
  if (!start.node || (end && !end.node)) {
    return {
      found: false as const, graphUrl: '/explore',
      missing: !start.node ? 'package' : 'target',
      candidates: (!start.node ? start : end)?.candidates ?? [],
    };
  }
  const links = index.adjacent.get(start.node.id) ?? [];
  const count = (kind: string, direction?: Link['direction']) =>
    new Set(links.filter(l => l.kind === kind && (!direction || l.direction === direction)).map(l => l.node.id)).size;
  const unique = new Map<string, Link>();
  for (const link of links) if (!unique.has(link.node.id)) unique.set(link.node.id, link);
  // Surface connections across ports even when a library has hundreds of
  // internal packages. Preserve the edge priority within each group.
  const sample = [...unique.values()].sort((a, b) =>
    Number(a.node.library === start.node.library) - Number(b.node.library === start.node.library));
  const { reachable, ...route } = traverse(index.adjacent, start.node, end?.node);
  return {
    found: true as const, ...packageHit(start.node),
    counts: {
      neighbors: unique.size, imports: count('import', 'out'), importedBy: count('import', 'in'),
      references: count('reference', 'out'), referencedBy: count('reference', 'in'),
      sameLibrary: count('same-library'), sharedUpstream: count('shared-upstream'), reachable,
    },
    neighbors: sample.slice(0, 10).map(linkedPackage),
    target: end?.node && packageHit(end.node),
    ...route,
  };
}

// Compact facts for the first model turn, including deployments where the
// model answers without a tool call. Never splice the caller's words into the
// system prompt. Only fields from published catalog entries are included.
export function catalogContext(question: string) {
  const graph = getGraph();
  const totals = graph.packages.length ? {
    packages: graph.packages.length, edges: graph.edges.length,
    symbols: graph.libraries.every(l => typeof l.symbolCount === 'number')
      ? graph.libraries.reduce((sum, lib) => sum + (lib.symbolCount ?? 0), 0) : null,
  } : {};
  const matches = findLibraries(question).slice(0, 3);
  const origins: Record<string, number> = {};
  for (const { origin } of catalog) origins[origin] = (origins[origin] ?? 0) + 1;
  // Ground named relationship questions even if the model skips its first tool call.
  let connection;
  if (/\b(connect\w*|related|relationships?|imports?|depend\w*|graph|paths?)\b/i.test(question)) {
    const tokens = new Set(terms(question));
    const named = matches.filter(item => tokens.has(item.library) || tokens.has(item.name.toLowerCase()));
    if (named.length === 2) {
      const [start, end] = named.sort((a, b) => question.toLowerCase().indexOf(a.library) - question.toLowerCase().indexOf(b.library));
      const details = getConnections(start.package, end.package);
      if (details.found) {
        const { package: from, target, counts, hops, path, pathTruncated } = details;
        connection = { from, target, counts, hops, path, pathTruncated };
      }
    }
  }
  return JSON.stringify({ libraries: LIBS.length, origins, ...totals, matches, connection });
}
