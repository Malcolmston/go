// Run with the signed-in MyCVE CLI. The build itself needs no credentials.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { publicAdvisories } from '../api/_lib/mycve.ts';

const catalog = JSON.parse(execFileSync('cve', ['search', '--json', '--limit', '24'], { encoding: 'utf8' }));
const issues = publicAdvisories(catalog.items);
if (!issues.length) throw new Error('No published MyCVE entries. Previous snapshot retained.');
const data = { source: 'snapshot', fetchedAt: new Date().toISOString(), issues };
writeFileSync(new URL('../app/security/mycve-snapshot.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log('Saved ' + issues.length + ' public MyCVE advisories.');
