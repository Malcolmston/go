"use strict";
// Compare a checked-in input corpus against a compiled Go command and the
// installed, lockfile-pinned upstream. No golden answers are embedded.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const canonical=v=>Array.isArray(v)?v.map(canonical):
  v!==null&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
async function run(config){
  const root=path.resolve(__dirname,"..");
  const cases=JSON.parse(fs.readFileSync(path.join(__dirname,"cases.json"),"utf8"));
  const lock=require("./package-lock.json");
  const version=lock.packages["node_modules/"+config.upstream].version;
  const prepared=[];
  for(const c of cases) prepared.push(config.prepare?await config.prepare(c):c);
  const rootTmp=fs.mkdtempSync(path.join(os.tmpdir(),config.library+"-parity-"));
  try{
    const binary=path.join(rootTmp,process.platform==="win32"?"parity.exe":"parity");
    const build=spawnSync("go",["build","-buildvcs=false","-o",binary,"./cmd/parity"],{cwd:root,env:{...process.env,GOWORK:"off"},encoding:"utf8"});
    if(build.status!==0)throw Error(build.error?.message||build.stderr||"Go build failed");
    const execution=spawnSync(binary,[],{input:JSON.stringify(prepared),encoding:"utf8",maxBuffer:64*1024*1024});
    if(execution.status!==0)throw Error(execution.error?.message||execution.stderr||"Go runner failed");
    const actuals=JSON.parse(execution.stdout);
    if(actuals.length!==cases.length)throw Error("Incomplete Go result array");
    const report={library:config.library,upstream:config.upstream+"@"+version,
      upstreamEcosystem:"node",upstreamTool:"Node "+process.version,
      goModule:"github.com/malcolmston/go/"+config.library,cases:cases.length,
      match:0,mismatch:0,deviations:0,parityPercent:0,groups:Object.create(null),
      caseResults:[],mismatches:[],deviationCases:[]};
    for(let i=0;i<cases.length;i++){
      const c=cases[i];
      const expected=await config.upstreamRun(c,prepared[i]);
      const actual=config.goNormalize?await config.goNormalize(c,actuals[i]):actuals[i];
      const group=report.groups[c.group]??={cases:0,match:0,mismatch:0,deviations:0};
      group.cases++;
      let status;
      if(same(actual,expected)){
        report.match++;group.match++;status="match";
      }else if(config.deviation&&config.deviation(c,actual,expected,same)){
        report.deviations++;group.deviations++;status="deviation";report.deviationCases.push(c.id);
        console.log("DECLARED DEVIATION",c.id,c.deviation);
      }else{
        report.mismatch++;group.mismatch++;status="mismatch";report.mismatches.push(c.id);
        console.error("MISMATCH",c.id,"Go",JSON.stringify(actual),"upstream",JSON.stringify(expected));
      }
      report.caseResults.push({id:c.id,status});
    }
    report.parityPercent=(report.match+report.mismatch)?100*report.match/(report.match+report.mismatch):0;
    fs.writeFileSync(path.join(__dirname,"parity.json"),JSON.stringify(report,null,2)+"\n");
    console.log(`${report.match}/${report.match+report.mismatch} compared matched; ${report.deviations} declared deviations; ${report.parityPercent.toFixed(2)}%`);
    if(report.mismatch)process.exitCode=1;
  }finally{fs.rmSync(rootTmp,{recursive:true,force:true});}
}
module.exports={run};
