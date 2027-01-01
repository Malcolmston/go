// Run the pinned upstream release and the local compiled Go implementation against identical cases.
import * as upstreamPackage from "dayjs";
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
const here=new URL('./',import.meta.url), root=fileURLToPath(new URL('../',here));
const cases=JSON.parse(readFileSync(new URL('cases.json',here),'utf8'));
const upstream=upstreamPackage.default??upstreamPackage;
process.env.TZ="UTC";
function reference(c) {

 const x=c.input,d=upstream(x.date),o=upstream(x.other);
 switch(c.fn){
 case "parse":return d.toISOString();
 case "unix":return d.valueOf();
 case "add":return d.add(x.n,x.unit).toISOString();
 case "subtract":return d.subtract(x.n,x.unit).toISOString();
 case "start":return d.startOf(x.unit).toISOString();
 case "end":return d.endOf(x.unit).toISOString();
 case "diff":return d.diff(o,x.unit);
 case "format":return d.format(x.pattern);
 case "before":return d.isBefore(o);case "after":return d.isAfter(o);case "equal":return d.isSame(o);
 }

}
const go=spawnSync('go',['run','./cmd/parity'],{cwd:root,input:JSON.stringify(cases),encoding:'utf8',maxBuffer:8*1024*1024});
if(go.status!==0)throw new Error('Go adapter failed: '+go.stderr);
const actual=JSON.parse(go.stdout);
if(!Array.isArray(actual)||actual.length!==cases.length)throw new Error('Incomplete Go adapter output');
const fresh=()=>({cases:0,match:0,mismatch:0,deviations:0});
const groups=Object.create(null), totals=fresh(), mismatches=[], caseResults=[];
for(const [i,c] of cases.entries()){
 let expected;
 try{expected=JSON.parse(JSON.stringify(reference(c)))}catch(error){expected={error:"invalid"}}
 const status=isDeepStrictEqual(actual[i],expected)?'match':'mismatch';
 for(const n of [totals,groups[c.group]??=fresh()]){n.cases++;n[status]++}
 if(status==='mismatch')mismatches.push(c.id);
 caseResults.push({id:c.id,status,go:actual[i],upstream:expected});
}
const details={
 library:"dayjs",upstream:"dayjs@1.11.23",upstreamEcosystem:'node',goModule:"github.com/malcolmston/dayjs",mode:'live',
 ...totals,parityPercent:totals.match/(totals.match+totals.mismatch)*100,groups,mismatches,deviationCases:[],caseResults
};
writeFileSync(new URL('parity.json',here),JSON.stringify(details,null,2)+'\n');
console.log(JSON.stringify({library:details.library,upstream:details.upstream,...totals,parityPercent:details.parityPercent}));
if(mismatches.length){console.log(caseResults.filter(x=>x.status==='mismatch').slice(0,15));process.exitCode=1}
