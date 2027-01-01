import type { GraphPackage } from '../api/graph';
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
    return { library, root, packages, weight: Math.pow(packages.length, .74) + .45 };
  });
  return groupByOrigin(clusters, c => origin(c.library));
}

type Box = Point & Size;
type Placement = Point & { room: number };
type Weighted = { weight: number };

// Divide along the longer axis, keeping each library's area proportional to
// its package count with a sublinear scale so small libraries stay selectable.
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

export function overview(groups: Groups, size: Size) {
  const positions = new Map<string, Placement>();
  const blocks = groups.map(([, clusters]) => ({
    clusters: [...clusters].sort((a,b) => b.weight - a.weight),
    weight: clusters.reduce((sum,c) => sum + c.weight, 0),
  })).sort((a,b) => b.weight - a.weight);
  const bounds = { x: 10, y: 10, width: size.width - 20, height: size.height - 20 };
  pack(blocks, bounds, (block, area) => {
    pack(block.clusters, area, ({ root, packages }, rect) => {
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      const room = Math.min(rect.width - 5, rect.height * 3);
      positions.set(root.id, { x, y, room });
      // The golden angle separates adjacent endpoints even in a 200-node
      // cluster. Connections are always the original graph edges.
      let i = 0;
      for (const node of packages) {
        if (node === root) continue;
        const angle = ++i * 2.399963;
        const r = .43 * Math.sqrt(i / (packages.length - 1));
        positions.set(node.id, {
          x: x + rect.width * r * Math.cos(angle),
          y: y + rect.height * r * Math.sin(angle),
          room: 0,
        });
      }
    });
  });
  return positions;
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
