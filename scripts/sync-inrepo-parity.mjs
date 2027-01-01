// Publish the actual pinned-oracle results in the shared parity dashboard format.
// Run the module's own oracle first; --check rejects stale checked-in artifacts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const check = process.argv.includes('--check');
const ports = ['zod', 'jsonpatch', 'commander', 'xmlparser'];
const projectionOnly = process.argv.includes('--projection-only');
const requested = process.argv.slice(2).filter(x => x !== '--check' && x !== '--projection-only');
assert(!projectionOnly || requested.length === 0, 'projection-only cannot specify ports');
assert(requested.every(p => ports.includes(p)), 'unknown port');
const write = (p, content) => {
  const file = path.join(root, p);
  if (check) assert.equal(fs.readFileSync(file, 'utf8'), content, 'Stale '+p);
  else { fs.mkdirSync(path.dirname(file), {recursive:true}); fs.writeFileSync(file, content); }
};
const json = x => JSON.stringify(x, null, 2)+'\n';
const counts = () => ({cases:0,match:0,mismatch:0,deviations:0});
const xmlSymbols = {parse:['XMLParser.parse','Parser.Parse'],build:['XMLBuilder.build','Builder.Build'],validate:['XMLValidator.validate','Validate']};
const patchSymbols = {apply:['applyPatch','ApplyPatch'],operation:['applyOperation','ApplyOperation'],compare:['compare','Compare'],validate:['validate','Validate'],pointer:['getValueByPointer','GetValueByPointer']};
for (const port of projectionOnly ? [] : (requested.length ? requested : ports)) {
  const prefix = port + '/parity';
  const source = read(port === 'jsonpatch' ? prefix+'/parity.json' : port+'/parity.json');
  const raw = read(prefix+'/cases.json');
  const rows = Array.isArray(raw) ? raw : raw.cases;
  const cases = [];
  const caseResults = [];
  const groups = {};
  const symbols = new Map();
  const totals = counts();
  const seen = new Set();
  const xml = port === 'xmlparser' ? read(prefix+'/results.json') : null;
  if (xml) assert.equal(xml.length, rows.length);
  for (const [i,c] of rows.entries()) {
    const id = c.id ?? (c.group+'-'+c.name).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    const group = c.group ?? c.schema;
    const mapping = port === 'zod' ? ['schema.safeParse','Schema.SafeParse']
      : port === 'commander' ? ['Command.parse','Command.Parse']
      : port === 'jsonpatch' ? patchSymbols[c.mode] : xmlSymbols[c.op];
    assert(mapping && group && id && !seen.has(id), 'invalid or duplicate case '+id);
    seen.add(id);
    let status = 'match';
    if (xml) {
      assert.equal(xml[i].name,c.name);
      status = xml[i].status === 'deviations' ? 'deviation' : xml[i].status;
    } else if (source.deviationCases?.includes(id)) status = 'deviation';
    else if (source.mismatches?.includes(id)) status = 'mismatch';
    const deviation = status === 'deviation' ? (c.deviation ?? c.reason) : undefined;
    if (status === 'deviation') assert(deviation, 'missing explanation: '+id);
    const [upstreamFn,goFn] = mapping;
    cases.push({...c,id,group,fn:upstreamFn,upstreamFn,goFn,...(deviation ? {deviation} : {})});
    caseResults.push({id,status});
    const g = groups[group] ??= counts();
    const key = status === 'deviation' ? 'deviations' : status;
    assert(['match','mismatch','deviations'].includes(key));
    g.cases++; g[key]++; totals.cases++; totals[key]++;
    const symbol = symbols.get(upstreamFn) ?? {upstreamFn,goFn,ids:[],differs:false};
    symbol.ids.push(id); symbol.differs ||= status !== 'match';
    symbols.set(upstreamFn,symbol);
  }
  for (const [k,v] of Object.entries(totals)) assert.equal(v,source[k],port+' '+k);
  assert.deepEqual(groups,source.groups,port+' group totals');
  const report = {library:port,upstream:source.upstream,upstreamEcosystem:'node',
    goModule:'github.com/malcolmston/'+port,...totals,parityPercent:source.parityPercent,
    groups,mismatches:caseResults.filter(c=>c.status==='mismatch').map(c=>c.id),
    deviationCases:caseResults.filter(c=>c.status==='deviation').map(c=>c.id),caseResults};
  const dir = 'parity/'+port;
  write(dir+'/parity.json',json(report));
  write(dir+'/cases/initial.json',json({cases}));
  const coverage = [
    '# '+port+' — parity coverage','',
    '- **Upstream oracle:** `'+source.upstream+'` (pinned npm release).',
    '- **Go port under test:** `'+report.goModule+'` (repository working tree).',
    '- **Reproduce:** follow the [module README](../../'+port+'/README.md), then run `node scripts/sync-inrepo-parity.mjs '+port+'`.','',
    '## What is compared','',
    'The initial, bounded corpus compares the pinned upstream implementation and the Go port. Reported parity excludes declared deviations; no upstream-wide API coverage is implied.',
    'See [API deviations](../../'+port+'/API-DEVIATIONS.md) for intentional differences and unsupported behavior.','',
    '## Measured symbol coverage','',
    '| Upstream symbol | Go symbol | Status | Cases |','| --- | --- | --- | --- |',
    ...[...symbols.values()].map(s=>'| `'+s.upstreamFn+'` | `'+s.goFn+'` | '+(s.differs?'differs':'match')+' | '+s.ids.map(id=>'`'+id+'`').join(', ')+' |'),'',
  ].join('\n');
  write(dir+'/COVERAGE.md',coverage);
  console.log(port, totals);
}

// The browser and Node-based test loaders share this lightweight projection.
// Importing raw JSON directly in TypeScript requires loader-specific attributes.
const phaseTwoPorts = ["decimal", "exceljs", "networkx", "graphql", "docx", "scipy", "sklearn", "turf", "jsonata", "toml"];
const expansionPorts = read("data/port-expansion.json").integrated.map(p => p.id);
const projection = Object.fromEntries([...ports, ...phaseTwoPorts, ...expansionPorts].map(port => {
  const {upstream,cases,match,mismatch,deviations,parityPercent} = read('parity/'+port+'/parity.json');
  return [port,{upstream,cases,match,mismatch,deviations,parityPercent}];
}));
write('src/inrepoParity.ts','// Generated by scripts/sync-inrepo-parity.mjs; do not edit.\nexport const IN_REPO_PARITY = '+JSON.stringify(projection,null,2)+' as const;\n');
