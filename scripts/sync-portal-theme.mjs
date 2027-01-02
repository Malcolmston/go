// Derive the standalone Workers' palette from the existing main site's CSS.
// No main-site source or build output is modified.
import { readFile, writeFile } from 'node:fs/promises';
const source = await readFile(new URL('../app/site.css', import.meta.url), 'utf8');
const tokens = source.match(/:root\s*\{([^}]+)\}\s*:root\[data-theme="light"\]\s*\{([^}]+)\}/);
if (!tokens) throw Error('Could not locate the primary portal palette');
const output = '// Generated from app/site.css by scripts/sync-portal-theme.mjs.\n' +
  'export const darkTokens = ' + JSON.stringify(tokens[1]) + ';\n' +
  'export const lightTokens = ' + JSON.stringify(tokens[2]) + ';\n';
const target = new URL('../services/shared/portal-tokens.mjs', import.meta.url);
if (process.argv.includes('--check')) {
  if (await readFile(target, 'utf8') !== output) throw Error('Subdomain portal tokens are out of sync');
} else await writeFile(target, output);
