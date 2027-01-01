import fs from 'node:fs';import {execFileSync} from 'node:child_process';import {isDeepStrictEqual} from 'node:util';import {evaluate} from './oracle.mjs';
const cases=JSON.parse(fs.readFileSync(new URL('./cases.json',import.meta.url),'utf8')).cases;
const gold=await Promise.all(cases.map(async c=>{try{return {ok:true,value:await evaluate(c.input)}}catch{return {ok:false}}}));
const cwd=new URL('../',import.meta.url);
const actual=JSON.parse(execFileSync('go',['run','./cmd/parity'],{cwd,input:JSON.stringify({cases}),encoding:'utf8',maxBuffer:8*1024*1024}));
let groups={},caseResults=[],mismatch=0;
for(let n=0;n<cases.length;n++){const c=cases[n];const match=isDeepStrictEqual(actual[n],gold[n]);if(!match){mismatch++;console.error(c.id,JSON.stringify(gold[n]),JSON.stringify(actual[n]));}let g=groups[c.group]??={cases:0,match:0,mismatch:0,deviations:0};g.cases++;g[match?'match':'mismatch']++;caseResults.push({id:c.id,status:match?'match':'mismatch'});}
const report={library:"plimit",upstream:"p-limit@7.3.3",upstreamEcosystem:'node',goModule:"github.com/malcolmston/plimit",cases:cases.length,match:cases.length-mismatch,mismatch,deviations:0,parityPercent:Math.round((cases.length-mismatch)*10000/cases.length)/100,groups,mismatches:caseResults.filter(c=>c.status==='mismatch').map(c=>c.id),deviationCases:[],caseResults};
for(const [file,value] of [['expected.json',gold],['parity.json',report]]){const url=new URL('./'+file,import.meta.url),text=JSON.stringify(value,null,2)+'\n';if(process.argv.includes('--check')){if(fs.readFileSync(url,'utf8')!==text)throw Error(file+' is stale')}else fs.writeFileSync(url,text);}
console.log("plimit",report.match,report.cases,'matches');if(mismatch)process.exitCode=1;
