import { queryTokens, search, type SearchResult, type SearchScope } from './bm25';
import { getSymbols, readDataJson } from './data';

interface SearchDatabase {
  prepare(sql: string): {
    bind(...values: (string | number)[]): {
      all<T>(): Promise<{ success: boolean; results: T[] }>;
    };
  };
}

interface Manifest { table: string; count: number }
let version: Manifest | undefined;

// Resolve the binding inside the request. Only the immutable manifest is cached.
async function getIndex() {
  const { getCloudflareContext } = await import('@opennextjs/cloudflare');
  const db = (getCloudflareContext().env as { DOCS_SEARCH?: SearchDatabase }).DOCS_SEARCH;
  if (!db) return null;
  if (!version) {
    const file = readDataJson('search-version.json') as Manifest;
    if (!/^docs_fts_[0-9a-f]{12}$/.test(file.table) || !Number.isSafeInteger(file.count) || file.count <= 0) {
      return null;
    }
    version = file;
  }
  return { db, ...version };
}

export async function searchBackend() {
  try {
    const index = await getIndex();
    if (index) {
      // The importer writes consecutive row IDs in one transaction. Check the
      // last row without scanning the whole table on every health request.
      const last = await index.db.prepare('SELECT rowid FROM ' + index.table + ' WHERE rowid = ?')
        .bind(index.count).all();
      if (last.success && last.results.length === 1) return 'd1';
    }
  } catch { /* A local build or unavailable D1 still serves the bundled index. */ }
  return 'memory';
}

async function fullText(query: string, limit: number, scope: SearchScope) {
  const index = await getIndex();
  if (!index) return [];
  const { db, table } = index;
  // The UI and Ask supply plain text. Never interpret FTS operators, column
  // names or wildcards from a query. Bound prefix expansion for short terms.
  const terms = queryTokens(query).slice(0, 12);
  if (!terms.length) return [];
  const match = terms.map(term => '"' + term + '"' + (term.length >= 3 ? '*' : '')).join(' AND ');
  const filters = [table + ' MATCH ?'];
  const values: (number | string)[] = [match];
  if (scope.library) {
    filters.push('library = ?');
    values.push(scope.library);
  }
  if (scope.kinds?.length) {
    filters.push('kind IN (' + scope.kinds.map(() => '?').join(',') + ')');
    values.push(...scope.kinds);
  }
  // FTS5 scores are negative. Keep the existing API's higher-is-better convention.
  const sql = 'SELECT id, name, kind, library, packageImportPath, signature, doc, anchor, ' +
    ' -bm25(' + table + ', 9, 3, 5, 1, 2, 0, 0, 0, 2) AS score FROM ' + table +
    ' WHERE ' + filters.join(' AND ') +
    ' ORDER BY (name = ? COLLATE NOCASE) DESC, score DESC, rowid LIMIT ?';
  const result = await db.prepare(sql).bind(...values, query, limit).all<SearchResult>();
  return result.success ? result.results : [];
}

export async function searchDocumentation(query: string, limit: number, scope: SearchScope) {
  if (!query) return { hits: [], backend: 'memory' as const };
  try {
    const hits = await fullText(query, limit, scope);
    if (hits.length) return { hits, backend: 'd1' as const };
  } catch {
    // Neither missing bindings nor temporary D1 failures should break lookups.
  }
  // The bundled ranker also handles misspellings and looser multiword matches.
  return { hits: search(getSymbols(), query, limit, scope), backend: 'memory' as const };
}
