import * as d3 from 'd3';
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const cases=JSON.parse(readFileSync(path.join(dir,'cases.json'),'utf8'));
const go=spawnSync('go',['run','./cmd/parity'],{cwd:dir,input:JSON.stringify(cases),encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
if(go.status!==0)throw Error('Go runner failed');
const results=JSON.parse(go.stdout);
if(results.length!==cases.length)throw Error('incomplete Go runner');
function oracle(c){
 if(c.op==='scale')return d3.scaleLinear().domain(c.values.slice(0,2)).range(c.values.slice(2)).call(null,c.x);
 if(c.op==='ticks')return d3.ticks(c.x,c.y,c.n);
 if(c.op==='range')return d3.range(c.x,c.y,c.z);
 if(['quantile','bisectLeft','bisectRight'].includes(c.op))return d3[c.op](c.values,c.x);
 return d3[c.op](c.values)??null;
}
function same(a,b){if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((x,i)=>same(x,b[i]));return a===b;}
const rows=cases.map((c,i)=>{if(results[i].id!==c.id)throw Error('wrong case order');return{id:c.id,status:same(oracle(c),results[i].value)?'match':'mismatch'};});
const match=rows.filter(x=>x.status==='match').length;
const report={library:'d3',upstream:'d3@7.9.0',goModule:'github.com/malcolmston/d3',cases:rows.length,match,mismatch:rows.length-match,deviations:0,caseResults:rows};
writeFileSync(path.join(dir,'parity.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
