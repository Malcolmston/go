// Run with pnpm search:sync after pnpm prebuild. Only load changed corpora.
// There is no public write endpoint, and existing version tables stay intact.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const target = 'goported-docs-search';
const wrangler = ['d1', 'execute', target, '--config', 'wrangler.jsonc', '--remote'];
function query(sql) {
  const raw = execFileSync('wrangler', [...wrangler, '--json', '--command', sql], { encoding: 'utf8' });
  const [result] = JSON.parse(raw);
  if (!result?.success) throw new Error('D1 search verification failed');
  return result.results[0];
}

const dir = mkdtempSync(join(tmpdir(), 'goported-index-'));
try {
  const sql = join(dir, 'index.sql');
  execFileSync(process.execPath, ['scripts/build-d1-search.mjs', sql], { stdio: 'inherit' });
  const { table, count } = JSON.parse(readFileSync('api/_data/search-version.json', 'utf8'));
  if (!/^docs_fts_[0-9a-f]{12}$/.test(table) || !(count > 0)) throw new Error('Invalid search manifest');
  const rowCount = () => query('SELECT COUNT(*) AS n FROM ' + table).n;
  const exists = query("SELECT name FROM sqlite_schema WHERE name='" + table + "'");
  if (!exists || rowCount() !== count) {
    execFileSync('wrangler', [...wrangler, '--file', sql, '--yes'], { stdio: 'inherit' });
    if (rowCount() !== count) throw new Error('Incomplete D1 search import');
  }
  if (!query("SELECT rowid FROM " + table + " WHERE " + table + " MATCH 'express' LIMIT 1")) {
    throw new Error('No full-text match for Express');
  }
  console.log('Verified', count, 'search records in', target);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
