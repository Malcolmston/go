// Adapter of the checked-in Turf run.py comparison. Both sides are executed
// on the exact same JSON-lines corpus; no recorded responses are read.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const cases=JSON.parse(fs.readFileSync('parity/cases.json','utf8'));
const data=cases.map(c=>JSON.stringify(c)).join('\n')+'\n';
function run(cmd,args){const p=spawnSync(cmd,args,{input:data,encoding:'utf8',maxBuffer:8*1024*1024,timeout:30000});if(p.status!==0)throw Error('runner failed');return p.stdout.trim().split('\n').filter(Boolean).map(JSON.parse);}
function equal(a,b){if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=Math.max(1e-10,1e-9*Math.max(Math.abs(a),Math.abs(b)));if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]));if(a&&b&&typeof a==='object'&&typeof b==='object'){const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>Object.hasOwn(b,x)&&equal(a[x],b[x]));}return a===b;}
const go=run(process.env.LIVE_PARITY_GO_BINARY,[]),up=run(process.execPath,['parity/oracle.mjs']);
if(go.length!==cases.length||up.length!==cases.length)throw Error('case count mismatch');
const report={library:'turf',upstream:'@turf/turf@7.5.1',goModule:'github.com/malcolmston/turf',cases:cases.length,match:0,mismatch:0,deviations:0,caseResults:[]};
for(let i=0;i<cases.length;i++){const c=cases[i],g=go[i],u=up[i];if(c.id!==g.id||c.id!==u.id)throw Error('case order mismatch');const matched=g.ok===u.ok&&(!g.ok||equal(g.value,u.value));const status=matched?'match':c.deviation?'deviation':'mismatch';report[status==='deviation'?'deviations':status]++;report.caseResults.push({id:c.id,status});}
fs.writeFileSync('parity/parity.json',JSON.stringify(report));
if(report.mismatch)process.exitCode=1;
