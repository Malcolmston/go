// One graph traversal for the streamed tool and local, model-free lookups.
// Use the common fields of the browser and server indexes. No filesystem
// modules or server data are imported into the client bundle.
import { LIBS } from './data';
import type { Graph as Index, GraphPackage as Package } from '../api/_lib/data';

type GraphPackage = Pick<Package, 'id' | 'name' | 'library' | 'importPath' | 'symbolCount'>;
type Graph = {
  packages: GraphPackage[];
  edges: Pick<Index['edges'][number], 'source' | 'target' | 'kind'>[];
};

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

function packageHit(node: GraphPackage) {
  return {
    library: librarySlug(node.library), package: node.importPath, name: node.name,
    symbolCount: node.symbolCount ?? null,
    url: symbolLink(node.library, node.importPath),
    graphUrl: '/explore?package=' + encodePathPart(node.importPath),
  };
}

const upstream = new Map(LIBS.map(lib => [lib.id, lib.node]));

// The index joins distinct projects by the organization that owns them.
// Carry the concrete evidence with the edge so readers and the model see
// the same explanation, even when a path is traversed in reverse.
export function ownerNote(from: string, to: string) {
  const a = upstream.get(librarySlug(from));
  const b = upstream.get(librarySlug(to));
  if (!a || !b || a === b || !a.includes('/') || !b.includes('/')) return;
  const owner = a.split('/')[0];
  if (!owner || owner !== b.split('/')[0]) return;
  return a + ' and ' + b + ' are separate repositories owned by ' + owner +
    '. This edge records ownership only. It establishes no shared code, ancestry or dependency.';
}

type Link = { from: GraphPackage; node: GraphPackage; kind: Graph['edges'][number]['kind']; direction: 'in' | 'out' };
const kinds = ['import', 'reference', 'shared-upstream', 'same-library'];

function indexGraph(graph: Graph) {
  const packages = new Map(graph.packages.map(p => [p.id, p]));
  const adjacent = new Map<string, Link[]>();
  for (const node of graph.packages) adjacent.set(node.id, []);
  for (const edge of graph.edges) {
    const source = packages.get(edge.source);
    const target = packages.get(edge.target);
    if (!source || !target || source === target || !kinds.includes(edge.kind)) continue;
    adjacent.get(source.id)!.push({ from: source, node: target, kind: edge.kind, direction: 'out' });
    adjacent.get(target.id)!.push({ from: target, node: source, kind: edge.kind, direction: 'in' });
  }
  // Where multiple relationships join the same packages, show imports first.
  for (const links of adjacent.values()) {
    links.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      b.direction.localeCompare(a.direction) || a.node.id.localeCompare(b.node.id));
  }
  return { packages, adjacent };
}

const cache = new WeakMap<Graph, ReturnType<typeof indexGraph>>();

function graphIndex(graph: Graph) {
  let index = cache.get(graph);
  if (!index) {
    index = indexGraph(graph);
    cache.set(graph, index);
  }
  return index;
}

function resolvePackage(graph: Graph, packages: Map<string, GraphPackage>, value: string) {
  const key = value.trim().slice(0, 200).replace(/^goported\.com\//i, '').replace(/^socket\.io(?=\/|$)/i, 'socketio');
  if (!key) return { candidates: [] };
  const exact = packages.get('goported.com/' + key) ?? packages.get('goported.com/' + key.toLowerCase());
  if (exact) return { node: exact };
  const matches = graph.packages.filter(p => p.library === repositoryId(key) ||
    p.importPath.endsWith('/' + key) || p.name === key);
  return matches.length === 1 ? { node: matches[0] } : { candidates: matches.slice(0, 6).map(packageHit) };
}

function linkedPackage({ from, node, kind, direction }: Link) {
  const evidence = kind === 'shared-upstream' ? ownerNote(from.library, node.library) : undefined;
  return { ...packageHit(node), kind, direction, ...(evidence && { evidence }) };
}

// Keep complete neighborhoods local. A reverse import or an ownership relation
// must never consume one of the limited direct-import slots in the chat tool.
function groupsFor(links: Link[]) {
  const imports = new Map<string, Link>();
  const importers = new Map<string, Link>();
  const related = new Map<string, Link>();
  for (const edge of links) {
    const group = edge.kind !== 'import' ? related : edge.direction === 'out' ? imports : importers;
    const id = edge.node.id;
    // Reciprocal ownership edges are symmetric. A type reference and membership
    // to the same package also need only one node in this view.
    if (!group.has(id) || edge.kind === 'shared-upstream') group.set(id, edge);
  }
  const rank = (edge: Link) => edge.kind === 'shared-upstream' ? 0 : edge.kind === 'reference' ? 1 : 2;
  const others = [...related.values()].sort((a, b) => rank(a) - rank(b));
  const all = new Map<string, Link>();
  for (const edge of [...imports.values(), ...importers.values(), ...others]) {
    if (!all.has(edge.node.id)) all.set(edge.node.id, edge);
  }
  return {
    imports: [...imports.values()], importers: [...importers.values()],
    related: others, all: [...all.values()],
  };
}

export type ConnectionView = 'imports' | 'importers' | 'related' | 'all';

export function packageNeighborhood(graph: Graph, packagePath: string) {
  const links = graphIndex(graph).adjacent.get(packagePath);
  if (!links) return null;
  const groups = groupsFor(links);
  return {
    imports: groups.imports.map(linkedPackage), importers: groups.importers.map(linkedPackage),
    related: groups.related.map(linkedPackage), all: groups.all.map(linkedPackage),
  };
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

export function traceConnections(graph: Graph, packagePath: string, target?: string) {
  const index = graphIndex(graph);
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
  const { all } = groupsFor(links);
  // Prioritize direct imports before cross-port context and inbound examples.
  const rank = (link: Link) => link.kind === 'import' && link.direction === 'out' ? 0
    : link.node.library !== start.node!.library ? 1 : 2;
  const sample = all.sort((a, b) => rank(a) - rank(b) || kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  const { reachable, ...route } = traverse(index.adjacent, start.node, end?.node);
  return {
    found: true as const, ...packageHit(start.node),
    counts: {
      neighbors: all.length, imports: count('import', 'out'), importedBy: count('import', 'in'),
      references: count('reference', 'out'), referencedBy: count('reference', 'in'),
      sameLibrary: count('same-library'), sharedUpstream: count('shared-upstream'), reachable,
    },
    neighbors: sample.slice(0, 10).map(linkedPackage),
    target: end?.node && packageHit(end.node),
    ...route,
  };
}
