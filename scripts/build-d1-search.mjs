// Run after build-graph-data.ts. Each corpus has its own table so the current
// Worker can serve the previous version while Cloudflare imports a new one.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
if (!target || process.argv.length !== 3 || (target.startsWith('-') && target !== '--manifest-only')) {
  throw new Error('Usage: node scripts/build-d1-search.mjs <output.sql | --manifest-only>');
}

const { symbols } = JSON.parse(readFileSync('api/_data/symbols.json', 'utf8'));
if (!Array.isArray(symbols) || !symbols.length) throw new Error('Missing documentation symbols');

// Ignore generatedAt. Bump the prefix when changing the schema or tokenization.
const hash = createHash('sha256').update('goported-search-v1\n').update(JSON.stringify(symbols)).digest('hex');
const table = 'docs_fts_' + hash.slice(0, 12);
const fields = ['name', 'packageImportPath', 'library', 'doc', 'signature', 'kind', 'id', 'anchor'];

// Preserve exact identifiers in the original columns. Index extra words so
// e.g. "HTTP server 2" can also match NewHTTPServer2 without a custom tokenizer.
function extraTokens(symbol) {
  const words = new Set();
  for (const field of ['name', 'packageImportPath', 'library', 'signature', 'doc']) {
    for (const token of symbol[field].match(/[a-zA-Z0-9]+/g) ?? []) {
      const parts = token.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-zA-Z])(?=\d)|(?<=\d)(?=[a-zA-Z])/);
      if (parts.length > 1) for (const part of parts) words.add(part.toLowerCase());
    }
  }
  return [...words].join(' ');
}

function literal(value) {
  if (typeof value !== 'string') throw new Error('Expected string in symbol record');
  // Keep SQL delimiters, comments, escapes and line breaks out of the import
  // parser altogether. CAST preserves the original text and its FTS5 behavior.
  if (/['"\\;\x00-\x1f\x60]|--|\/\*|\*\//.test(value)) {
    return "CAST(X'" + Buffer.from(value).toString('hex') + "' AS TEXT)";
  }
  return "'" + value + "'";
}

if (target !== '--manifest-only') {
  const sql = [
    'CREATE VIRTUAL TABLE IF NOT EXISTS ' + table +
    " USING fts5(name, packageImportPath, library, doc, signature, kind UNINDEXED, id UNINDEXED, anchor UNINDEXED, tokens, tokenize='unicode61');",
  ];
  const head = 'INSERT OR REPLACE INTO ' + table + '(rowid,' + fields.join(',') + ',tokens) VALUES ';
  const maxBytes = 84000;
  const fixedBytes = Buffer.byteLength(head + ';\n');
  let rows = [];
  let bytes = fixedBytes;
  for (const [index, symbol] of symbols.entries()) {
    const columns = fields.map(field => literal(symbol[field]));
    const row = '(' + [index + 1, ...columns, literal(extraTokens(symbol))].join(',') + ')';
    const size = Buffer.byteLength(row) + 1;
    if (fixedBytes + size > maxBytes) throw new Error('Record exceeds D1 statement limit at row ' + (index + 1));
    if (bytes + size > maxBytes) {
      sql.push(head + rows.join(',') + ';');
      rows = [];
      bytes = fixedBytes;
    }
    rows.push(row);
    bytes += size;
  }
  sql.push(head + rows.join(',') + ';');
  writeFileSync(target, sql.join('\n') + '\n');
}

const version = { table, count: symbols.length };
writeFileSync('api/_data/search-version.json', JSON.stringify(version) + '\n');
console.log('D1 documentation index', table, symbols.length, 'symbols');
