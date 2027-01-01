// Run the pinned upstream release and the local compiled Go implementation against identical cases.
import * as upstreamPackage from "superstruct";
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
const here=new URL('./',import.meta.url), root=fileURLToPath(new URL('../',here));
const cases=JSON.parse(readFileSync(new URL('cases.json',here),'utf8'));
const upstream=upstreamPackage.default??upstreamPackage;
function reference(c) {

 let s;
 switch(c.input.kind){
 case "string":s=upstream.string();break;
 case "length":s=upstream.size(upstream.string(),2,5);break;
 case "number":s=upstream.number();break;
 case "integer":s=upstream.max(upstream.min(upstream.integer(),-5),10);break;
 case "boolean":s=upstream.boolean();break;
 case "array":s=upstream.size(upstream.array(upstream.integer()),1,3);break;
 case "person":s=upstream.object({name:upstream.size(upstream.string(),2,Infinity),age:upstream.optional(upstream.min(upstream.integer(),0)),active:upstream.boolean()});break;
 case "nullable":s=upstream.nullable(upstream.string());break;
 case "required":s=upstream.string();break;
 case "unknown":s=upstream.type({name:upstream.string()});break;
 }
 return upstream.is(c.input.value,s);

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
 library:"superstruct",upstream:"superstruct@2.0.2",upstreamEcosystem:'node',goModule:"github.com/malcolmston/superstruct",mode:'live',
 ...totals,parityPercent:totals.match/(totals.match+totals.mismatch)*100,groups,mismatches,deviationCases:[],caseResults
};
writeFileSync(new URL('parity.json',here),JSON.stringify(details,null,2)+'\n');
console.log(JSON.stringify({library:details.library,upstream:details.upstream,...totals,parityPercent:details.parityPercent}));
if(mismatches.length){console.log(caseResults.filter(x=>x.status==='mismatch').slice(0,15));process.exitCode=1}
