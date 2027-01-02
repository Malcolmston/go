import { LIBS } from './data';
import { ecosystemOf } from './libraryOrigins';
import { slug } from './askIndex';

export type CatalogStatsInput = {
  metric: 'libraries' | 'packages' | 'symbols';
  groupBy: 'ecosystem' | 'library';
  libraries?: string[];
  ecosystem?: string;
  limit?: number;
};

type LibraryCounts = { id: string; packageCount?: number; symbolCount?: number };
type Row = { id: string; label: string; value: number };
export const statsSource = 'GoPorted package index';
export const maxStatsRows = 12;

const libraryIds = new Map(LIBS.flatMap(lib =>
  [lib.id, lib.name].map(key => [key.toLowerCase(), lib.id] as const)));
const origins = new Map(LIBS.map(ecosystemOf).map(origin => [origin.toLowerCase(), origin]));
for (const alias of ['node', 'nodejs', 'javascript', 'npm']) origins.set(alias, 'Node.js');
origins.set('golang', 'Go');

// The server and offline Ask use the same generated index. Its symbol counts
// exclude the extra package records included in the D1 full-text search table.
export function summarizeCatalog(input: CatalogStatsInput, libraries: readonly LibraryCounts[]) {
  const { metric } = input;
  const groupBy = metric === 'libraries' ? 'ecosystem' : input.groupBy;
  const limit = Math.min(maxStatsRows, Math.max(1, input.limit ?? (groupBy === 'library' ? 8 : maxStatsRows)));
  const index = new Map(libraries.map(lib => [slug(lib.id), lib]));
  const ecosystem = input.ecosystem ? origins.get(input.ecosystem.trim().toLowerCase()) : undefined;
  const selected = new Set<string>();
  let unmatched = 0;
  for (const key of input.libraries ?? []) {
    const id = libraryIds.get(key.trim().toLowerCase().replace(/^goported\.com\//, ''));
    if (id) selected.add(id);
    else unmatched++;
  }

  const groups = new Map<string, Row>();
  let libraryCount = 0;
  let missingCounts = 0;
  let total = 0;
  for (const lib of LIBS) {
    const origin = ecosystemOf(lib);
    if (input.libraries && !selected.has(lib.id)) continue;
    if (input.ecosystem && origin !== ecosystem) {
      if (input.libraries) unmatched++;
      continue;
    }
    const entry = index.get(lib.id);
    const value = metric === 'libraries' ? 1 : metric === 'packages' ? entry?.packageCount : entry?.symbolCount;
    if (value === undefined || !Number.isSafeInteger(value) || value < 0) {
      missingCounts++;
      continue;
    }
    const id = groupBy === 'library' ? lib.id : origin;
    const label = groupBy === 'library' ? lib.name : origin;
    const row = groups.get(id) ?? { id, label, value: 0 };
    row.value += value;
    groups.set(id, row);
    libraryCount++;
    total += value;
  }

  // Keep totals over the full filtered selection even when only the top rows fit.
  const rows = [...groups.values()].sort((a, b) =>
    b.value - a.value || a.label.localeCompare(b.label, 'en')).slice(0, limit);
  return {
    source: statsSource, metric, groupBy, ecosystem, libraryCount, missingCounts, unmatched,
    groupCount: groups.size, total, rows,
  };
}

export type CatalogStats = ReturnType<typeof summarizeCatalog>;
