import type { GraphPackage, GraphEdge } from '../api/graph';
import { groupByOrigin } from '../libraryOrigins';
import { LIBS } from '../data';
import { ecosystemOf } from './EcosystemIcon';

const catalog = new Map(LIBS.map(lib => [lib.id, lib]));
export const slug = (id: string) => id === 'socket.io' ? 'socketio' : id;
export const origin = (id: string) => {
  const lib = catalog.get(slug(id));
  return lib ? ecosystemOf(lib) : 'Other';
};
export const libraryName = (id: string) => catalog.get(slug(id))?.name ?? id;
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Cluster = {
  library: string;
  root: GraphPackage;
  packages: GraphPackage[];
  weight: number;
};
export type Groups = [string, Cluster[]][];
export function groupPackages(packages: GraphPackage[]): Groups {
  const byLibrary = new Map<string, GraphPackage[]>();
  for (const pkg of packages) {
    const entries = byLibrary.get(pkg.library) ?? [];
    entries.push(pkg);
    byLibrary.set(pkg.library, entries);
  }
  const clusters = [...byLibrary].map(([library, packages]) => {
    // The same-library links in graph.json form a star about the module root.
    const root = packages.reduce((a, b) => a.importPath.length <= b.importPath.length ? a : b);
    return { library, root, packages, weight: packages.length + 1 };
  });
  return groupByOrigin(clusters, c => origin(c.library));
}

type Box = Point & Size;
type Placement = Point & { room: number; spacing?: number };
export type Grouping = 'Origin' | 'Library' | 'Connections';
export type Region = Box & { name: string; color?: string; count: number; caption: boolean };
type Weighted = { weight: number };

// Divide along the longer axis, keeping each library's area proportional to
// its package count with an extra cell for the root.
function pack<T extends Weighted>(items: T[], box: Box, place: (item: T, space: Box) => void) {
  if (!items.length) return;
  if (items.length === 1) { place(items[0], box); return; }
  const weight = items.reduce((sum, item) => sum + item.weight, 0);
  let cut = 1;
  let left = items[0].weight;
  while (cut < items.length - 1 && left + items[cut].weight / 2 < weight / 2) {
    left += items[cut++].weight;
  }
  const fraction = left / weight;
  const { width, height } = box;
  const split = width >= height;
  const first = split ? { ...box, width: width * fraction } : { ...box, height: height * fraction };
  const next = split
    ? { ...box, x: box.x + first.width, width: width - first.width }
    : { ...box, y: box.y + first.height, height: height - first.height };
  pack(items.slice(0, cut), first, place);
  pack(items.slice(cut), next, place);
}

// Give each node its own cell. Distribute spare cells across rows, not in a
// single ragged tail. Center each library root among its own packages.
function grid(packages: GraphPackage[], rect: Box, positions: Map<string, Placement>, root?: GraphPackage) {
  const count = packages.length;
  const rows = Math.max(1, Math.min(count, Math.round(Math.sqrt(count * rect.height / rect.width))));
  const height = rect.height / rows;
  const cells: Placement[] = [];
  for (let row = 0; row < rows; row++) {
    const cols = Math.round((row + 1) * count / rows) - Math.round(row * count / rows);
    const width = rect.width / cols;
    for (let col = 0; col < cols; col++) {
      cells.push({
        x: rect.x + (col + .5) * width,
        y: rect.y + (row + .5) * height,
        room: Math.max(0, width - 5),
        spacing: Math.min(width, height),
      });
    }
  }
  if (root) {
    const distance = (a: Point) => Math.hypot(a.x - rect.x - rect.width/2, a.y - rect.y - rect.height/2);
    const center = cells.reduce((a,b) => distance(a) <= distance(b) ? a : b);
    const index = packages.indexOf(root);
    cells[cells.indexOf(center)] = cells[index];
    cells[index] = center;
  }
  packages.forEach((pkg, i) => positions.set(pkg.id, cells[i]));
}

function byConnections(clusters: Cluster[], edges: GraphEdge[]) {
  const links = new Map<string, Set<string>>();
  for (const { source, target } of edges) {
    if (source === target) continue;
    if (!links.has(source)) links.set(source, new Set());
    if (!links.has(target)) links.set(target, new Set());
    links.get(source)!.add(target);
    links.get(target)!.add(source);
  }
  const buckets = ['Isolated', '1 neighbor', '2–4 neighbors', '5+ neighbors'].map(name =>
    ({ name, packages: [] as GraphPackage[] }));
  for (const cluster of clusters) {
    for (const pkg of cluster.packages) {
      const n = links.get(pkg.id)?.size ?? 0;
      buckets[n < 2 ? n : n < 5 ? 2 : 3].packages.push(pkg);
    }
  }
  return buckets.filter(b => b.packages.length);
}

export function overview(groups: Groups, size: Size, grouping: Grouping, edges: GraphEdge[]) {
  const positions = new Map<string, Placement>();
  const regions: Region[] = [];
  const clusters = groups.flatMap(([, items]) => items);
  const bounds = { x: 5, y: 5, width: Math.max(1,size.width - 10), height: Math.max(1,size.height - 10) };
  // Reserve caption space only when there is enough room for actual nodes.
  const region = (name: string, count: number, box: Box, color?: string) => {
    const caption = grouping === 'Connections'
      ? box.height >= 44 && box.width >= 36
      : box.height >= 58 && box.width >= Math.min(145, 24 + name.length * 6);
    const head = caption ? 25 : 0;
    regions.push({ ...box, name, count, color, caption });
    const pad = Math.min(4, box.width * .15, box.height * .15);
    return { x: box.x + pad, y: box.y + pad + head,
      width: box.width - 2 * pad, height: box.height - 2 * pad - head };
  };
  if (grouping === 'Connections') {
    // Keep small connection groups wide enough for a compact heading, even
    // in a narrow portrait viewport.
    const buckets = byConnections(clusters, edges).map(b => ({ ...b, weight: b.packages.length + 100 }));
    pack(buckets, bounds, ({name, packages}, box) => grid(packages, region(name, packages.length, box), positions));
  } else if (grouping === 'Library') {
    pack(clusters.sort((a,b) => b.weight - a.weight || a.library.localeCompare(b.library)), bounds, (c, box) => {
      grid(c.packages, region(libraryName(c.library), c.packages.length, box, origin(c.library)), positions, c.root);
    });
  } else {
    const blocks = groups.map(([name, items]) => ({
      name, items, weight: items.reduce((sum,c) => sum + c.weight, 0) + 20,
    })).sort((a,b) => b.weight - a.weight);
    pack(blocks, bounds, ({name, items}, box) => {
      const area = region(name, items.reduce((sum,c) => sum + c.packages.length, 0), box, name);
      pack([...items].sort((a,b) => b.weight - a.weight), area, (c, cell) => grid(c.packages, cell, positions, c.root));
    });
  }
  return { positions, regions };
}

// Keep the active package in the middle and its nearest neighbors on either
// side. Narrow screens reserve a row in the middle for the selected node.
export function neighborhood(center: string, neighbors: string[], size: Size) {
  const positions = new Map<string, Placement>();
  const stacked = size.width < 485;
  const room = Math.min(174, size.width * (stacked ? .44 : .285));
  const x = size.width / 2;
  const y = size.height / 2;
  positions.set(center, { x, y, room: stacked ? Math.min(215, size.width - 20) : room });
  const rows = Math.ceil(neighbors.length / 2);
  const step = Math.max(61, Math.min(125, (size.height - (stacked ? 78 : 18)) / rows));
  neighbors.forEach((id, index) => {
    const row = Math.floor(index / 2);
    const offset = row - (rows - 1) / 2;
    const upper = row < Math.ceil(rows / 2);
    const gap = stacked ? (upper ? (rows % 2 ? -65 : -36) : (rows % 2 ? 0 : 36)) : 0;
    positions.set(id, {
      x: x + (index % 2 ? 1 : -1) * size.width * (stacked ? .245 : .335),
      y: y + offset * step + gap,
      room,
    });
  });
  return positions;
}
