#!/usr/bin/env node
// Direct export discovery against npm packages installed from existing parity lockfiles.
// This is a name-mapping candidate list, not a behavior score or a confirmed API inventory.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const args = process.argv.slice(2);
const names = args.filter((a,i)=>!a.startsWith('--') && (i===0 || args[i-1]!=='--output'));
const outputAt = args.indexOf('--output');
const output = outputAt>=0 ? resolve(args[outputAt+1]) : join(root,'data','upstream-export-candidates.json');
const audit = JSON.parse(readFileSync(join(root,'data','port-gap-audit.json'),'utf8'));
const selected = args.includes('--all') ? audit.libraries.map(r=>r.library) : names;
if (!selected.length || selected.some(name=>!audit.libraries.some(r=>r.library===name))) {
  console.error('Usage: node scripts/audit-upstream-exports.mjs <library> [...] [--output path] or --all');
  process.exit(2);
}
const exactPackage = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;
const version = /^\d+\.\d+\.\d+(?:[-+][0-9a-z.-]+)*$/i;
const normal = s => s.toLowerCase().replace(/[^a-z0-9]/g,'');
const read = p => JSON.parse(readFileSync(p,'utf8'));

function declaredNames(name) {
  const p = join(root,'public','docs',name+'.json');
  if (!existsSync(p)) return null;
  const set = new Set();
  for (const pack of read(p).packages ?? []) {
    for (const kind of ['consts','vars','funcs','types']) {
      for (const x of pack[kind] ?? []) {
        if (x.name) set.add(normal(x.name));
        for (const method of x.methods ?? []) if (method.name) set.add(normal(method.name));
      }
    }
  }
  return set;
}

// Use property descriptors, never call exports, instantiate classes, or invoke getters.
const probe = `
const name=process.argv[2];
const known=new Set(['constructor','length','name','prototype','arguments','caller']);
const members=new Set();
const add=(prefix,obj)=>{
  if ((typeof obj!=='object'||obj===null)&&typeof obj!=='function') return;
  for (const [key,d] of Object.entries(Object.getOwnPropertyDescriptors(obj))) {
    if (known.has(key)||key.startsWith('_')||key==='default') continue;
    const label=prefix?prefix+'.'+key:key;
    members.add(label);
    const v=d.value;
    const proto=typeof v==='function' ? Object.getOwnPropertyDescriptor(v,'prototype')?.value : null;
    if (proto && typeof proto==='object') {
      for (const p of Object.getOwnPropertyNames(proto)) {
        if (!known.has(p)&&!p.startsWith('_')) members.add(label+'.'+p);
      }
    }
  }
};
const mod=await import(name);
add('',mod);
const d=Object.getOwnPropertyDescriptor(mod,'default');
if(d && 'value' in d) { add('',d.value); const proto=typeof d.value==='function'?Object.getOwnPropertyDescriptor(d.value,'prototype')?.value:null; if(proto) add('default',proto); }
process.stdout.write(JSON.stringify([...members].sort()));
`;

const scans=[];
for (const name of [...new Set(selected)]) {
  const row = audit.libraries.find(r=>r.library===name);
  const dir = join(root,'parity',name,'node');
  const pkg = join(dir,'package.json'), lock = join(dir,'package-lock.json');
  // Do not substitute unrelated dependencies for the original.
  const upstreamText = typeof row.upstream==='string' ? row.upstream : Object.values(row.upstream??{}).join(' ');
  if (row.flags.includes('indirect-oracle')) {
    scans.push({library:name,status:'indirect-oracle-excluded',upstream:row.upstream});
    continue;
  }
  const hasLock=existsSync(pkg)&&existsSync(lock);
  let resolved=hasLock?read(lock):null;
  let targets=[];
  let singlePin=null;
  if(hasLock) {
    const manifest=read(pkg);
    const dependencies={...manifest.dependencies,...manifest.devDependencies};
    targets=Object.keys(dependencies).filter(dep=>{
      const locked=resolved.packages?.['node_modules/'+dep]?.version;
      return exactPackage.test(dep)&&version.test(locked??'')&&upstreamText.includes(dep+'@'+locked);
    });
  } else {
    // Newer scoped harnesses record an exact npm package in their report
    // but do not have a dedicated node lockfile. Never infer ecosystem.
    const reportPath=join(root,'parity',name,'parity.json');
    const report=existsSync(reportPath)?read(reportPath):null;
    const i=upstreamText.lastIndexOf('@');
    const dep=upstreamText.slice(0,i), v=upstreamText.slice(i+1);
    if(report?.upstreamEcosystem==='node' && i>0 && exactPackage.test(dep) && version.test(v)) {
      targets=[dep];
      singlePin=v;
    }
  }
  if (!targets.length) {
    scans.push({library:name,status:'no-explicit-original-package-in-lock',upstream:row.upstream});
    continue;
  }
  const tmp=mkdtempSync(join(tmpdir(),'go-original-'));
  try {
    let npmArgs;
    if(hasLock) {
      copyFileSync(pkg,join(tmp,'package.json'));
      copyFileSync(lock,join(tmp,'package-lock.json'));
      npmArgs=['ci'];
    } else {
      writeFileSync(join(tmp,'package.json'),JSON.stringify({private:true,dependencies:{[targets[0]]:singlePin}}));
      npmArgs=['install','--save-exact'];
    }
    const install=spawnSync('npm',[...npmArgs,'--ignore-scripts','--no-fund','--no-audit'],{cwd:tmp,encoding:'utf8',timeout:120000,maxBuffer:1024*1024,env:{...process.env,CI:'1'}});
    if (install.status!==0) {
      scans.push({library:name,status:'install-failed',detail:String(install.error?.message??install.stderr??'').slice(-600)});
      continue;
    }
    resolved=read(join(tmp,'package-lock.json'));
    writeFileSync(join(tmp,'probe.mjs'),probe);
    const go=declaredNames(name);
    for(const dep of targets) {
      const pin=resolved.packages?.['node_modules/'+dep]?.version;
      if(!version.test(pin??'') || (singlePin!==null && pin!==singlePin)) {
        scans.push({library:name,package:dep,status:'installed-pin-mismatch'});
        continue;
      }
      const result=spawnSync(process.execPath,['probe.mjs',dep],{cwd:tmp,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
      if(result.status!==0) {
        scans.push({library:name,package:dep,version:pin,status:'import-failed',detail:String(result.error?.message??result.stderr??'').slice(-600)});
        continue;
      }
      try {
        const exports=JSON.parse(result.stdout);
        const candidates=go===null?null:exports.filter(s=>!go.has(normal(s.split('.').at(-1))));
        scans.push({library:name,package:dep,version:pin,status:'scanned',dependencyResolution:hasLock?'committed-lockfile':'direct-exact-pin-fresh-transitives',publicNames:exports.length,goDocumentedSimpleNames:go?.size??null,unmappedNameCandidates:candidates,originalNames:exports});
      } catch {
        scans.push({library:name,package:dep,version:pin,status:'invalid-probe-output'});
      }
    }
  } finally {
    rmSync(tmp,{recursive:true,force:true});
  }
}
mkdirSync(resolve(output,'..'),{recursive:true});
writeFileSync(output,JSON.stringify({schemaVersion:1,baseline:audit.baseline,scope:'actual pinned npm root/default own exports and public prototype names; no semantic comparison, no deep/subpath enumeration; unmapped names are candidates only',scans},null,2)+'\n');
for(const scan of scans) console.log(scan.library,scan.package??'',scan.status,scan.publicNames??'',scan.unmappedNameCandidates?.length??'');
