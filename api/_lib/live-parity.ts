// Executes only prepared, deployment-pinned parity artifacts. No caller-controlled
// commands, packages, code, case inputs, paths or environment variables.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { getCloudflareParityCatalog, allowCloudflareParity } from './live-parity-cloudflare';

export interface LiveRunner {
  id: string; group: string; upstream: string; goModule: string; gitSha: string;
  cases: number; entry: string; kind?: 'script'|'test'; report?: 'parity.json'|'parity/parity.json'; archiveBytes: number; rawBytes: number; sha256: string; target: string;
  provider?: 'cloudflare'; snapshotId?: string; sourceCommit?: string; language?: string; expiresAt?: string; aggregate?: boolean;
}
interface Manifest { schema: number; target: string; runners: Record<string, LiveRunner> }
type Verdict = 'match' | 'mismatch' | 'deviation';
interface VerdictRow { id: string; status: Verdict }
export interface LiveResult {
  library: string; upstream: string; goModule: string; gitSha: string;
  cases: number; match: number; mismatch: number; deviations: number;
  parityPercent: number; caseResults: VerdictRow[]; startedAt: string; completedAt: string;
  durationMs: number; runId: string; mode: 'live';
}

const BASE = path.join(process.cwd(), 'live-parity-artifacts');
const SAFE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_MS = 35_000;
const MAX_ARCHIVE = 45 * 1024 * 1024;
const MAX_RAW = 100 * 1024 * 1024;
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const requests = new Map<string, { until: number; count: number }>();
let running = 0;

export async function getManifest(): Promise<Manifest> {
  try {
    const doc = JSON.parse(await fs.readFile(path.join(BASE, 'manifest.json'), 'utf8')) as Manifest;
    if (doc.schema !== 1 || !doc.runners || typeof doc.runners !== 'object') throw Error('bad manifest');
    return doc;
  } catch { return {schema:1,target:'unprepared',runners:{}}; }
}
export async function getSandboxManifest(): Promise<Record<string,LiveRunner>> {
  const cf=await getCloudflareParityCatalog();
  if(cf!==null)return cf;
  if(process.env.NEXT_PUBLIC_DEPLOY_ENV==='cloudflare-production')return {};
  if(process.env.LIVE_PARITY_SANDBOX_ENABLED!=='1')return {};
  try {
    const data=JSON.parse(await fs.readFile(path.join(BASE,'sandbox-manifest.json'),'utf8')) as Record<string,LiveRunner>;
    return Object.fromEntries(Object.entries(data).filter(([id,r])=>SAFE_ID.test(id)&&r.id===id&&r.group==='sandbox'&&
      ['node','python','java','ruby','elixir','rust','c'].includes(r.language??'')&&Date.parse(r.expiresAt??'')>Date.now()&&/^snap_[a-zA-Z0-9_-]+$/.test(r.snapshotId??'')&&
      /^[0-9a-f]{40}$/.test(r.gitSha)&&/^[0-9a-f]{40}$/.test(r.sourceCommit??'')));
  }catch{return {};}
}
export async function publicCatalog(): Promise<Record<string, Omit<LiveRunner,'entry'|'sha256'|'archiveBytes'|'rawBytes'|'target'>>> {
  const m = await getManifest();
  const items: Record<string, Omit<LiveRunner,'entry'|'sha256'|'archiveBytes'|'rawBytes'|'target'>> = {};
  for (const [id,r] of Object.entries(m.runners)) {
    if (SAFE_ID.test(id) && r.id === id && /^node[0-9]+$/.test(r.group))
      items[id] = {id,group:r.group,upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,cases:r.cases};
  }
  for(const [id,r] of Object.entries(await getSandboxManifest()))if(!Object.hasOwn(items,id))
    items[id]={id,group:'sandbox',upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,cases:r.cases};
  return items;
}

type Count = 'cases'|'match'|'mismatch'|'deviations';
export function validateReport(raw: unknown, r: LiveRunner) {
  if (!raw || typeof raw !== 'object') throw Error('invalid report');
  const v = raw as Record<string,unknown>;
  // The migrated GoPorted modules retain some older report labels in their
  // checked-in upstream adapters. Accept only the exact previous module alias
  // for this same gitlink; the packaged binary and digest still pin the source.
  const modules=[r.goModule];
  if(r.goModule==='goported.com/'+r.id)modules.push('github.com/malcolmston/'+r.id);
  if(r.id==='jsonpatch')modules.push(...modules.map(m=>m+' (working tree)'));
  if(v.library!==r.id || v.upstream!==r.upstream || typeof v.goModule!=='string'||!modules.includes(v.goModule))throw Error('unexpected report identity');
  const vals = {} as Record<Count,number>;
  for(const k of ['cases','match','mismatch','deviations'] as Count[]) {
    if(!Number.isSafeInteger(v[k]) || Number(v[k])<0) throw Error('invalid counts');
    vals[k]=Number(v[k]);
  }
  if(vals.cases!==r.cases || vals.match+vals.mismatch+vals.deviations!==vals.cases)
    throw Error('incomplete or inconsistent comparison');
  if(r.aggregate && !Array.isArray(v.caseResults)){
    const denominator=vals.match+vals.mismatch;
    if(!denominator)throw Error('no compared cases');
    return {...vals,parityPercent:100*vals.match/denominator,caseResults:[]};
  }
  if(!Array.isArray(v.caseResults) || v.caseResults.length!==r.cases)throw Error('missing case results');
  const seen=new Set<string>(), counts={match:0,mismatch:0,deviation:0};
  const rows: VerdictRow[]=v.caseResults.map((x:unknown)=>{
    if(!x||typeof x!=='object')throw Error('invalid case');
    const c=x as Record<string,unknown>;
    if(typeof c.id!=='string'||c.id.length>200||seen.has(c.id)||!['match','mismatch','deviation'].includes(String(c.status)))throw Error('invalid case verdict');
    const status=c.status as Verdict;seen.add(c.id);counts[status]++;
    return {id:c.id,status};
  });
  if(counts.match!==vals.match||counts.mismatch!==vals.mismatch||counts.deviation!==vals.deviations)throw Error('verdict count mismatch');
  const denominator=vals.match+vals.mismatch;
  return {...vals,parityPercent:denominator?100*vals.match/denominator:0,caseResults:rows};
}

// No shell. All arguments are generated from deployment-owned manifest entries.
// Child processes cannot inherit application credentials. Kill the process group
// on timeouts/cancellation, including any child started by a parity harness.
function execute(file:string,args:string[],cwd:string,env:NodeJS.ProcessEnv,signal:AbortSignal,acceptMismatch=false):Promise<void> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error('cancelled'));return;}
    const child=spawn(file,args,{cwd,env,stdio:['ignore','pipe','pipe'],detached:true,shell:false});
    let bytes=0,done=false,exceeded=false;
    function kill(){if(child.pid){try{process.kill(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}}}
    function abort(){kill();}
    function finish(err?:Error){if(done)return;done=true;signal.removeEventListener('abort',abort);err?reject(err):resolve();}
    signal.addEventListener('abort',abort,{once:true});
    for(const stream of [child.stdout,child.stderr])stream.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>1024*1024){exceeded=true;kill();}});
    child.once('error',()=>finish(Error('runner startup failed')));
    child.once('close',(code)=>finish(signal.aborted?Error('run cancelled or timed out'):exceeded?Error('runner output limit'):code===0||(acceptMismatch&&code===1)?undefined:Error('runner failed')));
  });
}

// Build artifacts use Python's POSIX/PAX tar writer. Extract only bounded
// regular files via Node, without relying on a tar executable in the function.
export async function extractPrepared(blob:Buffer,temp:string,signal:AbortSignal){
  const data=gunzipSync(blob,{maxOutputLength:MAX_RAW+32*1024*1024});
  const seen=new Set<string>();let pos=0,raw=0,paxPath:string|undefined,files=0;
  const field=(b:Buffer,start:number,end:number)=>b.subarray(start,end).toString('utf8').split('\0')[0];
  let jobs:Promise<unknown>[]=[];
  async function flush(){await Promise.all(jobs);jobs=[];}
  while(pos+512<=data.length){
    if(signal.aborted)throw Error('cancelled');
    const h=data.subarray(pos,pos+512);pos+=512;
    if(h.every(x=>x===0))break;
    const sizeText=field(h,124,136).trim();
    if(!/^[0-7]+$/.test(sizeText))throw Error('invalid archive size');
    const size=parseInt(sizeText,8);
    if(!Number.isSafeInteger(size)||pos+size>data.length)throw Error('truncated archive');
    const content=data.subarray(pos,pos+size);pos+=Math.ceil(size/512)*512;
    const type=h[156];
    if(type===120){
      if(size>64*1024)throw Error('oversized PAX metadata');
      let i=0;paxPath=undefined;
      while(i<size){const end=content.indexOf(32,i);if(end<0)throw Error('invalid PAX record');
        const n=Number(content.subarray(i,end).toString());if(!Number.isSafeInteger(n)||n<=end-i+1||i+n>size)throw Error('invalid PAX length');
        const record=content.subarray(end+1,i+n-1).toString();if(record.startsWith('path='))paxPath=record.slice(5);i+=n;}
      continue;
    }
    if(type!==0&&type!==48)throw Error('nonregular file in runner artifact');
    const prefix=field(h,345,500),name=paxPath??(prefix?prefix+'/'+field(h,0,100):field(h,0,100));paxPath=undefined;
    if(!name||name.length>2048||name.includes('\\')||name.split('/').some(x=>!x||x==='.'||x==='..')||seen.has(name))throw Error('unsafe artifact path');
    seen.add(name);raw+=size;files++;
    if(raw>MAX_RAW||files>80_000)throw Error('extraction budget exceeded');
    const dest=path.join(temp,name),mode=parseInt(field(h,100,108).trim(),8);
    jobs.push((async()=>{await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,content,{mode:(mode&0o111)?0o755:0o644,flag:'wx'});})());
    if(jobs.length>=32)await flush();
  }
  await flush();
  if(!files)throw Error('empty runner artifact');
}

export async function runPrepared(r:LiveRunner,signal:AbortSignal,stage:(stage:string)=>void):Promise<LiveResult> {
  const started=Date.now(),runId=crypto.randomUUID();
  if(!SAFE_ID.test(r.id)||!/^node[0-9]+$/.test(r.group)||!(r.kind==='test'?['TestParityLive','TestUpstreamParity','TestParity'].includes(r.entry):/^\w[\w.-]*\.(?:mjs|cjs|js)$/.test(r.entry))||
    !/^[0-9a-f]{64}$/.test(r.sha256)||r.archiveBytes>MAX_ARCHIVE||r.rawBytes>MAX_RAW||
    r.target!==process.platform+'-'+(process.arch==='x64'?'amd64':process.arch))throw Error('runner artifact unavailable for this runtime');
  const file=path.join(BASE,r.group,r.id+'.tar.gz'), blob=await fs.readFile(file);
  if(blob.length!==r.archiveBytes||createHash('sha256').update(blob).digest('hex')!==r.sha256)throw Error('runner artifact integrity mismatch');
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'go-parity-'));
  const timeout=new AbortController();
  const abort=()=>timeout.abort();
  const timer=setTimeout(abort,MAX_MS);
  signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted)abort();
  try {
    const nodeDir=path.dirname(process.execPath);
    const env:NodeJS.ProcessEnv={NODE_ENV:'production',PARITY_LIVE:'1',PARITY_REPORT:'1',COMMANDER_PARITY:'1',COMMANDER_PARITY_REPORT:'1',RUN_UPSTREAM_PARITY:'1',PARITY_REQUIRE_LIVE:'1',PARITY_GOLDEN:'0',PARITY_CROSS:'0',PATH:temp+':'+nodeDir+':/usr/bin:/bin',HOME:temp,TMPDIR:temp,TZ:'UTC',LANG:'C.UTF-8',LIVE_PARITY_GO_BINARY:path.join(temp,'port')};
    stage('preparing');
    // Archive is a build-only, integrity-checked artifact; it contains only
    // checked-in cases, locked npm dependencies, the compiled binary and a shim.
    await extractPrepared(blob,temp,timeout.signal);
    if(r.report&& !['parity.json','parity/parity.json'].includes(r.report))throw Error('bad report path');
    const report=path.join(temp,r.report||'parity/parity.json');
    // Refuse any archive that accidentally shipped a historical verdict.
    try { await fs.access(report); throw Error('archived report is forbidden'); } catch(e) {
      if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;
    }
    stage('running');
    if(r.kind==='test')await execute(path.join(temp,'harness'),['-test.run=^'+r.entry+'$','-test.count=1','-test.timeout=30s'],temp,env,timeout.signal,true);
    else await execute(process.execPath,[path.join(temp,'parity',r.entry)],temp,env,timeout.signal,true);
    stage('comparing');
    const stat=await fs.stat(report);
    if(stat.size>8*1024*1024)throw Error('report too large');
    const fresh=validateReport(JSON.parse(await fs.readFile(report,'utf8')),r);
    return {library:r.id,upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,...fresh,startedAt:new Date(started).toISOString(),
      completedAt:new Date().toISOString(),durationMs:Date.now()-started,runId,mode:'live'};
  } finally {
    clearTimeout(timer);signal.removeEventListener('abort',abort);await fs.rm(temp,{recursive:true,force:true});
  }
}

function takeSlot(req:Request): boolean {
 const now=Date.now();
 // Per-instance guard; deployments should also configure a distributed WAF
 // limit if public traffic is substantial. The bounded map never grows forever.
 for(const [id,v] of requests)if(v.until<=now)requests.delete(id);
 const key=(req.headers.get('cf-connecting-ip')||req.headers.get('x-vercel-forwarded-for')||'unknown').slice(0,80);
 const old=requests.get(key);
 if(running>=2 || (old&&old.count>=12) || (!old&&requests.size>=512))return false;
 requests.set(key,{until:old?.until??now+60_000,count:(old?.count??0)+1});running++;
 return true;
}
function json(body:unknown,status:number){return Response.json(body,{status,headers:HEADERS});}
export async function handleLiveRun(req:Request,group:string,runner=runPrepared):Promise<Response> {
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin)return json({error:'cross-origin execution not permitted'},403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'expected JSON'},415);
  const len=req.headers.get('content-length');
  if(len&&Number(len)>512)return json({error:'request too large'},413);
  if(!req.body)return json({error:'missing request'},400);
  const reader=req.body.getReader();let size=0,text='';
  try{
   const decoder=new TextDecoder();
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512){void reader.cancel();return json({error:'request too large'},413);}text+=decoder.decode(value,{stream:true});}
   text+=decoder.decode();
  }catch{return json({error:'invalid request'},400);}
  let m:unknown;try{m=JSON.parse(text);}catch{return json({error:'invalid JSON'},400);}
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==1||!('library' in m)||typeof m.library!=='string'||!SAFE_ID.test(m.library))return json({error:'expected allowed library id'},400);
  const id=m.library;
  const runners=group==='sandbox'?await getSandboxManifest():(await getManifest()).runners;
  const r=Object.hasOwn(runners,id)?runners[id]:undefined;
  if(!r||r.group!==group)return json({error:'live runner unavailable'},404);
  if(r.provider==='cloudflare'&&!(await allowCloudflareParity(req)))return Response.json({error:'Too many live runs; retry shortly.'},{status:429,headers:{...HEADERS,'Retry-After':'60'}});
  if(!takeSlot(req))return Response.json({error:'Too many live runs; retry shortly.'},{status:429,headers:{...HEADERS,'Retry-After':'60'}});
  const encoder=new TextEncoder(), abort=new AbortController();
  const cancel=()=>abort.abort();
  req.signal.addEventListener('abort',cancel,{once:true});
  let closed=false;
  const stream=new ReadableStream<Uint8Array>({
    async start(controller){
      const send=(obj:unknown)=>{if(!closed)try{controller.enqueue(encoder.encode(JSON.stringify(obj)+'\n'));}catch{closed=true;abort.abort();}};
      try{
        send({type:'stage',stage:'accepted',library:id});
        const result=await runner(r,abort.signal,stage=>send({type:'stage',stage}));
        send({type:'result',result});
      } catch (error) {
        console.warn('live parity failed', id, error instanceof Error ? error.message.slice(0,200) : 'unknown');
        // Report infrastructure failure explicitly. Never return the stored score.
        send({type:'error',message:'Live run did not complete. No parity result was recorded.'});
      } finally {
        running--;req.signal.removeEventListener('abort',cancel);
        if(!closed){closed=true;try{controller.close();}catch{/* cancelled */}}
      }
    },
    cancel(){closed=true;abort.abort();}
  });
  return new Response(stream,{headers:{...HEADERS,'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'}});
}
