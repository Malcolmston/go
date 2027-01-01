
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {upstream} from './oracle.mjs';
const cwd=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=JSON.parse(fs.readFileSync(path.join(cwd,'parity/cases.json'),'utf8'));
const metadata=JSON.parse(fs.readFileSync(path.join(cwd,'parity/package.json'),'utf8'));
const [name,version]=Object.entries(metadata.dependencies)[0];
const library=metadata.name.replace(/-parity$/,'');
const report={library,upstream:name+'@'+version,upstreamEcosystem:'node',upstreamTool:'Node '+process.version,goModule:fs.readFileSync(path.join(cwd,'go.mod'),'utf8').match(/^module\s+(\S+)/m)[1],cases:input.length,match:0,mismatch:0,deviations:0,parityPercent:0,groups:{},caseResults:[],mismatches:[],deviationCases:[]};
const eq=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b)):Array.isArray(a)&&Array.isArray(b)?a.length===b.length&&a.every((v,i)=>eq(v,b[i])):a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'?Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&eq(a[k],b[k])):a===b;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),library+'-oracle-'));
try{
 const bin=path.join(tmp,'parity');
 const build=spawnSync('go',['build','-o',bin,'./cmd/parity'],{cwd,encoding:'utf8',env:{...process.env,GOWORK:'off'}});
 if(build.status!==0)throw Error(build.stderr);
 const run=spawnSync(bin,[],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:16*1024*1024});
 if(run.status!==0)throw Error(run.stderr);
 const actual=JSON.parse(run.stdout);
 if(actual.length!==input.length)throw Error('Incomplete Go result');
 for(let i=0;i<input.length;i++){
  const c=input[i], g=report.groups[c.group]??={cases:0,match:0,mismatch:0,deviations:0};g.cases++;
  let expected;
  try{expected=await upstream(c)}catch(e){expected={error:'invalid input'}}
  const status=eq(actual[i],expected)?'match':'mismatch';
  report[status]++;g[status]++;report.caseResults.push({id:c.id,status});
  if(status==='mismatch'){report.mismatches.push(c.id);console.error(c.id,'Go:',JSON.stringify(actual[i]),'upstream:',JSON.stringify(expected));}
 }
 report.parityPercent=report.cases?100*report.match/report.cases:0;
 fs.writeFileSync(path.join(cwd,'parity/parity.json'),JSON.stringify(report,null,2)+'\n');
 console.log(report.match+'/'+report.cases+' match, '+report.mismatch+' mismatch');
 if(report.mismatch)process.exitCode=1;
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
