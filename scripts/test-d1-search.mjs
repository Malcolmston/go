// node --test scripts/test-d1-search.mjs (Node 22.13+)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('D1 imports are deterministic, lossless, bounded and keep the previous index searchable', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'goported-d1-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => {
    db.close();
    rmSync(cwd, { recursive: true, force: true });
  });
  const script = fileURLToPath(new URL('./build-d1-search.mjs', import.meta.url));
  const data = join(cwd, 'api/_data');
  mkdirSync(data, { recursive: true });
  const build = (symbols, generatedAt, target = 'search.sql') => {
    writeFileSync(join(data, 'symbols.json'), JSON.stringify({ symbols, generatedAt }));
    execFileSync(process.execPath, [script, target], { cwd });
    return JSON.parse(readFileSync(join(data, 'search-version.json'), 'utf8'));
  };

  const symbols = Array.from({ length: 80 }, (_, i) => ({
    id: 'id-' + i, name: 'NewHTTPServer2', library: 'example', kind: 'func',
    packageImportPath: 'goported.com/example', signature: 'func NewHTTPServer2()',
    doc: "αβ 東京\n'quoted'; -- test /* multiline */ \\\r\n".repeat(25), anchor: 'sym-NewHTTPServer2',
  }));
  const version = build(symbols, '2027-01-01');
  const { table } = version;
  assert.match(table, /^docs_fts_[a-f0-9]{12}$/);
  assert.equal(version.count, symbols.length);
  const sql = readFileSync(join(cwd, 'search.sql'), 'utf8');
  const statements = sql.trimEnd().split('\n');
  assert.ok(statements.length > 2);
  assert.ok(statements.every(s => Buffer.byteLength(s) < 85000));
  assert.deepEqual(build(symbols, '2027-01-02', '--manifest-only'), version);
  assert.deepEqual(build(symbols, '2027-01-03'), version);
  assert.equal(readFileSync(join(cwd, 'search.sql'), 'utf8'), sql);

  db.exec(sql);
  db.exec(sql);
  const count = name => db.prepare('SELECT count(*) AS n FROM ' + name).get().n;
  assert.equal(count(table), symbols.length);
  const result = db.prepare('SELECT * FROM ' + table + ' WHERE ' + table + ' MATCH ? AND rowid=1')
    .get('http AND server AND 2');
  for (const key in symbols[0]) assert.equal(result[key], symbols[0][key]);

  const next = build(symbols.slice(0, 1), '2027-01-04');
  assert.notEqual(next.table, table);
  db.exec(readFileSync(join(cwd, 'search.sql'), 'utf8'));
  assert.equal(count(next.table), 1);
  assert.equal(count(table), symbols.length);
});
