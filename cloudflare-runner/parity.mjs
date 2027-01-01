// Private fixed-oracle service. Nothing from a client reaches a shell or path
// except an exact ID already present in the immutable, reviewed pin manifest.
import { DurableObject } from 'cloudflare:workers';
import pins from '../data/cloudflare-parity-pins.json';
import deployment from './parity-runtime.json';

const all = new Map(pins.flatMap(row=>Object.entries(row.verified).map(([id,record])=>
  [id,{...record,id,language:row.runtime,sourceCommit:row.sourceCommit}])));
const ready = new Set(deployment.ready);
const safeRuntime = /^(node|python|java|ruby|elixir|rust|c)$/;
const imageReady = language => safeRuntime.test(language) && /^registry\.cloudflare\.com\/[a-f0-9]+\/[a-z0-9.-]+@sha256:[a-f0-9]{64}$/.test(deployment.images[language]||'');
export function publicParityCatalog() {
  return Object.fromEntries([...all].filter(([id,r])=>ready.has(id)&&imageReady(r.language)).map(([id,r])=>[id,{
    id,group:'sandbox',upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,cases:0,
    language:r.language,sourceCommit:r.sourceCommit,provider:'cloudflare'
  }]));
}

const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...(status===429?{'Retry-After':'30'}:{})}});
const EVIDENCE = String.raw`import json,re,sys
from pathlib import Path
p=Path('/tmp/live-parity-output')/sys.argv[1]
v=p/'verification.json'; log=p/'run.log'
if not v.is_file() or v.stat().st_size>128*1024 or not log.is_file() or log.stat().st_size>16*1024*1024:
    raise SystemExit('Missing or oversized fresh evidence')
if re.search(r'upstream runner:|go runner:|reply id mismatch:|runner closed its output|broken pipe|ModuleNotFoundError:|cannot load such file --',log.read_text(errors='replace'),re.I):
    raise SystemExit('Comparison subprocess failed')
print(v.read_text())
`;
async function bounded(stream,max) {
  if(!stream)return '';
  const reader=stream.getReader(), chunks=[];
  let size=0;
  try{
    while(true){
      const {done,value}=await reader.read(); if(done)break;
      size+=value.byteLength;
      if(size>max){await reader.cancel();throw Error('execution output too large');}
      chunks.push(value);
    }
    return await new Blob(chunks).text();
  }finally{reader.releaseLock();}
}
function environment(language) {
  const values={HOME:'/root',PATH:'/usr/local/go/bin:/opt/java/openjdk/bin:/usr/local/bundle/bin:/usr/local/cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',GOPATH:'/go',GOWORK:'off',GOMAXPROCS:'2',GIT_TERMINAL_PROMPT:'0',TZ:'UTC',LANG:'C.UTF-8'};
  if(language==='java') values.JAVA_HOME='/opt/java/openjdk';
  if(language==='ruby') Object.assign(values,{GEM_HOME:'/usr/local/bundle',BUNDLE_APP_CONFIG:'/usr/local/bundle'});
  if(language==='rust') Object.assign(values,{CARGO_HOME:'/usr/local/cargo',RUSTUP_HOME:'/usr/local/rustup'});
  return values;
}
async function exec(container,cmd,language,signal) {
  const proc=await container.exec(cmd,{cwd:'/opt/goported',env:environment(language),signal});
  const [stdout,,code]=await Promise.all([bounded(proc.stdout,132*1024),bounded(proc.stderr,132*1024),proc.exitCode]);
  if(code!==0)throw Error(cmd[1]==='-c'?'Evidence command failed':'Comparison driver failed');
  return stdout;
}
async function compare(container,r,signal) {
  await exec(container,['python3','scripts/live-parity/sandbox_driver.py',r.language,r.id],r.language,signal);
  const v=JSON.parse(await exec(container,['python3','-c',EVIDENCE,r.id],r.language,signal));
  if(v.harness!==r.id||v.runtime!==r.language||v.sourceCommit!==r.sourceCommit||
    v.goSourceCommits?.[r.goModule]!==r.gitSha||!['matched','differences'].includes(v.status))throw Error('Comparison identity mismatch');
  const c=v.counts;
  if(!c||!['total','match','mismatch','deviations','errors'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||
    c.errors||!c.total||c.match+c.mismatch+c.deviations!==c.total||!c.match&&!c.mismatch)throw Error('Incomplete comparison');
  return {harness:r.id,runtime:r.language,sourceCommit:r.sourceCommit,goSourceCommits:{[r.goModule]:r.gitSha},status:v.status,counts:c};
}

async function readLibrary(request) {
  const reader=request.body?.getReader();
  if(!reader)return null;
  const chunks=[];let size=0;
  for(;;){
    const {done,value}=await reader.read(); if(done)break;
    size+=value.byteLength;if(size>512){await reader.cancel();return null;} chunks.push(value);
  }
  const body=JSON.parse(await new Blob(chunks).text());
  if(!body||Object.keys(body).length!==1||!Object.hasOwn(body,'library')||typeof body.library!=='string')return null;
  const r=all.get(body.library);
  return r&&ready.has(r.id)&&imageReady(r.language)?r:null;
}

export class LiveParitySandbox extends DurableObject {
  active=false;
  cleanupPromise=null;
  async destroy(){
    if(!this.cleanupPromise){
      this.cleanupPromise=(async()=>{
        const c=this.ctx.container;
        if(!c)throw Error('Missing parity container');
        if(c.running||await c.inspect()) await c.destroy();
        if(await c.inspect())throw Error('Parity cleanup incomplete');
      })().finally(()=>{this.cleanupPromise=null;});
    }
    await this.cleanupPromise;
  }
  async release(){await this.ctx.storage.deleteAlarm();await this.ctx.storage.delete('lease');}
  async fetch(request){
    const path=new URL(request.url).pathname;
    let selected=[],operator=false;
    if(request.method!=='POST')return json({error:'Not found'},404);
    if(path==='/parity/run'){
      let r;try{r=await readLibrary(request);}catch{return json({error:'Invalid library'},400);}
      if(!r)return json({error:'Live runner unavailable'},404);
      selected=[r];
    }else{
      const m=/^\/parity\/verify\/(node|python|java|ruby|elixir|rust|c)\/(0|[1-9][0-9]*)$/.exec(path);
      if(!m||!imageReady(m[1]))return json({error:'Not found'},404);
      selected=[...all.values()].filter(r=>r.language===m[1]).slice(Number(m[2])*5,(Number(m[2])+1)*5);
      if(!selected.length)return json({error:'Not found'},404);
      operator=true;
    }
    const now=Date.now(),day=new Date(now).toISOString().slice(0,10),language=selected[0].language;
    const admitted=await this.ctx.storage.transaction(async tx=>{
      const previous=await tx.get('budget');
      const count=previous?.day===day?previous.count:0;
      if(await tx.get('lease')||count>=160||(previous?.last&&now-previous.last<10_000))return false;
      await tx.put('lease',now);await tx.put('budget',{day,count:count+1,last:now});return true;
    });
    if(!admitted)return json({error:'Live parity is busy or at its daily limit'},429);
    this.active=true;
    let response,phase='start';
    const deadline=operator?170_000:100_000;
    try{
      await this.ctx.storage.setAlarm(now+deadline+15_000);
      await this.destroy();
      const container=this.ctx.container;
      const image=container.images[language];
      if(!image)throw Error('Missing configured immutable runtime');
      const signal=AbortSignal.any([request.signal,AbortSignal.timeout(deadline)]);
      container.start({image,instance:'standard-2',enableInternet:false});
      await container.setInactivityTimeout(30_000);
      const results=[];
      // Operator batches contain only build-verified pinned corpus programs;
      // each public request runs a single comparison in a new VM.
      for(const r of selected){phase=r.id;results.push(await compare(container,r,signal));}
      response=json(operator?{results,durationMs:Date.now()-now}:results[0]);
    }catch(error){
      console.warn('Live parity unavailable',language,phase,error instanceof Error?error.name:'unknown');
      response=json({error:'Live comparison did not complete'},503);
    }finally{
      try{await this.destroy();await this.release();}
      catch{await this.ctx.storage.setAlarm(Date.now()+15_000);response=json({error:'Runner cleanup pending'},503);}
      finally{this.active=false;}
    }
    return response;
  }
  async alarm(){
    try{await this.destroy();if(!this.active)await this.release();else await this.ctx.storage.setAlarm(Date.now()+15_000);}
    catch{await this.ctx.storage.setAlarm(Date.now()+15_000);}
  }
}

