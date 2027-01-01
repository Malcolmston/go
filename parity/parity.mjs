// Run the pinned upstream release and the local compiled Go implementation against identical cases.
import * as upstreamPackage from "validator";
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
const here=new URL('./',import.meta.url), root=fileURLToPath(new URL('../',here));
const cases=JSON.parse(readFileSync(new URL('cases.json',here),'utf8'));
const upstream=upstreamPackage.default??upstreamPackage;
function reference(c) {
 switch(c.fn){case "email":return upstream.isEmail(c.input.s);case "uuid":return upstream.isUUID(c.input.s);case "ip":return upstream.isIP(c.input.s);case "integer":return upstream.isInt(c.input.s);case "numeric":return upstream.isNumeric(c.input.s);case "hex":return upstream.isHexColor(c.input.s);case "json":return upstream.isJSON(c.input.s);case "base64":return upstream.isBase64(c.input.s);case "alpha":return upstream.isAlpha(c.input.s);case "alnum":return upstream.isAlphanumeric(c.input.s);case "bool":return upstream.isBoolean(c.input.s);case "empty":return upstream.isEmpty(c.input.s);case "len":return upstream.isLength(c.input.s,{min:c.input.min,max:c.input.max});case "contains":return upstream.contains(c.input.s,c.input.other);case "equals":return upstream.equals(c.input.s,c.input.other);}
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
 library:"validator",upstream:"validator@13.15.35",upstreamEcosystem:'node',goModule:"github.com/malcolmston/validator",mode:'live',
 ...totals,parityPercent:totals.match/(totals.match+totals.mismatch)*100,groups,mismatches,deviationCases:[],caseResults
};
writeFileSync(new URL('parity.json',here),JSON.stringify(details,null,2)+'\n');
console.log(JSON.stringify({library:details.library,upstream:details.upstream,...totals,parityPercent:details.parityPercent}));
if(mismatches.length){console.log(caseResults.filter(x=>x.status==='mismatch').slice(0,15));process.exitCode=1}
