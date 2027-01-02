// Copy live module-oracle artifacts into the standard site report inventory.
// Normalize away runtime-environment fields, but retain all recorded verdicts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const expansion=JSON.parse(fs.readFileSync(path.join(root,'data/port-expansion.json'),'utf8'));
const ports=['exceljs','networkx','decimal','graphql','docx','scipy','sklearn','turf','jsonata','toml',...expansion.integrated.map(p=>p.id)];
const requested=process.argv.slice(2).filter(x=>x!=='--check'&&x!=='--canonical-only');
const check=process.argv.includes('--check');
const canonicalOnly=process.argv.includes('--canonical-only');
assert(!canonicalOnly||check,'canonical-only requires --check');
assert(requested.every(x=>ports.includes(x)));
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const write=(p,body)=>{
  const dest=path.join(root,p);
  if(check)assert.equal(fs.readFileSync(dest,'utf8'),body,'Stale '+p);
  else{fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);}
};
const json=x=>JSON.stringify(x,null,2)+'\n';
const fresh=()=>({cases:0,match:0,mismatch:0,deviations:0});
for(const port of requested.length?requested:ports){
  const source=canonicalOnly?'parity/'+port:port+'/parity';
  const doc=read(source+'/parity.json');
  const input=read(source+(canonicalOnly?'/cases/initial.json':'/cases.json'));
  const cases=Array.isArray(input)?input:input.cases;
  assert(Array.isArray(cases));
  const resultByID=new Map(doc.caseResults.map(x=>[x.id,x.status]));
  assert.equal(resultByID.size,cases.length,'Duplicate or incomplete verdict set: '+port);
  // Group labels such as "constructor" are valid and must not resolve to
  // Object.prototype properties.
  const ids=new Set(), totals=fresh(), groups=Object.create(null);
  for(const c of cases){
    assert(typeof c.id==='string'&&typeof c.group==='string'&&!ids.has(c.id),port+' invalid case');
    ids.add(c.id);
    const status=resultByID.get(c.id);
    assert(['match','mismatch','deviation'].includes(status),port+' missing verdict '+c.id);
    const category=status==='deviation'?'deviations':status;
    for(const count of [totals,groups[c.group]??=fresh()]){count.cases++;count[category]++;}
    if(status==='deviation')assert(c.deviation||c.reason||c.note||doc.deviationCases?.some(x=>x===c.id||x?.id===c.id),port+' missing deviation record '+c.id);
  }
  for(const [k,v] of Object.entries(totals))assert.equal(doc[k],v,port+' '+k);
  assert.deepEqual(doc.groups,{...groups},port+' group counts');
  assert.equal(Object.values(groups).reduce((n,g)=>n+g.cases,0),totals.cases,port+' sum of grouped cases');
  const measured=totals.match+totals.mismatch;
  assert(Math.abs(doc.parityPercent-(measured?totals.match/measured*100:0))<.011,port+' score');
  const {library,upstream,upstreamEcosystem,goModule:reportedModule,parityPercent}=doc;
  assert.equal(library,port);
  // Older oracle harnesses report the former GitHub vanity identifier even
  // though the pinned module declares goported.com. Verify the identifier
  // and use the actual go.mod identity for live reports. Every verdict and
  // case remains independently checked; canonical-only works without submodules.
  const allowedModules=['github.com/malcolmston/'+port,'goported.com/'+port];
  assert(allowedModules.includes(reportedModule),port+' reported module path');
  let goModule=reportedModule;
  if(!canonicalOnly){
    const declared=fs.readFileSync(path.join(root,port,'go.mod'),'utf8').match(/^module\s+(\S+)/m)?.[1];
    assert(allowedModules.includes(declared),port+' declared module path');
    goModule=declared;
  }
  const caseResults=cases.map(c=>({id:c.id,status:resultByID.get(c.id)}));
  const report={library,upstream,upstreamEcosystem,goModule,...totals,parityPercent,groups,
    mismatches:caseResults.filter(x=>x.status==='mismatch').map(x=>x.id),
    deviationCases:caseResults.filter(x=>x.status==='deviation').map(x=>x.id),caseResults};
  const dir='parity/'+port;
  write(dir+'/parity.json',json(report));
  write(dir+'/cases/initial.json',json({cases}));
  const coverage=fs.readFileSync(path.join(root,source,'COVERAGE.md'),'utf8')
    .replaceAll('(../API-DEVIATIONS.md)','(../../'+port+'/API-DEVIATIONS.md)')
    .replaceAll('(../README.md)','(../../'+port+'/README.md)');
  write(dir+'/COVERAGE.md',coverage);
  console.log(port,totals);
}
