import type { LiveRunner, LiveResult } from './live-parity';
import pinRows from '../../data/cloudflare-parity-pins.json';

type Bindings = {
  PLAYGROUND_RUNNER: { fetch(request: Request): Promise<Response> };
  PARITY_IP_LIMIT: { limit(input: {key:string}): Promise<{success:boolean}> };
};

const pins = new Map(pinRows.flatMap(row=>Object.entries(row.verified).map(([id,pin])=>
  [id,{...pin,id,language:row.runtime,sourceCommit:row.sourceCommit}] as const)));

async function bindings():Promise<Bindings|null> {
  try {
    const {getCloudflareContext}=await import('@opennextjs/cloudflare');
    const {env}=getCloudflareContext();
    const b=env as typeof env & Partial<Bindings>;
    return b.PLAYGROUND_RUNNER&&b.PARITY_IP_LIMIT?b as Bindings:null;
  } catch { return null; }
}

export async function getCloudflareParityCatalog():Promise<Record<string,LiveRunner>|null> {
  const b=await bindings();
  if(!b)return null;
  try{
    const res=await b.PLAYGROUND_RUNNER.fetch(new Request('https://goported-runner.internal/parity/catalog'));
    if(!res.ok)return {};
    const doc=await res.json() as {runners?:Record<string,Partial<LiveRunner>>};
    const result:Record<string,LiveRunner>={};
    for(const [id,r] of Object.entries(doc.runners||{})){
      const pin=pins.get(id);
      if(!pin||r.id!==id||r.provider!=='cloudflare'||r.group!=='sandbox'||r.goModule!==pin.goModule||
         r.gitSha!==pin.gitSha||r.upstream!==pin.upstream||r.sourceCommit!==pin.sourceCommit||r.language!==pin.language)continue;
      result[id]={...pin,provider:'cloudflare',group:'sandbox',cases:0,entry:'',archiveBytes:0,rawBytes:0,sha256:'',target:'cloudflare'};
    }
    return result;
  }catch{return {};}
}

export async function allowCloudflareParity(request:Request):Promise<boolean> {
  const b=await bindings();
  if(!b)return false;
  try{return (await b.PARITY_IP_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'unknown'})).success;}
  catch{return false;}
}

export async function runCloudflareParity(r:LiveRunner,signal:AbortSignal,stage:(stage:string)=>void):Promise<LiveResult>{
  const b=await bindings();
  if(!b||r.provider!=='cloudflare')throw Error('Cloudflare live parity unavailable');
  const started=Date.now(),runId=crypto.randomUUID();
  stage('preparing');
  stage('running');
  const res=await b.PLAYGROUND_RUNNER.fetch(new Request('https://goported-runner.internal/parity/run',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:r.id}),
    signal:AbortSignal.any([signal,AbortSignal.timeout(120_000)]),
  }));
  if(!res.ok)throw Error('Cloudflare comparison did not complete');
  stage('comparing');
  const v=await res.json() as {
    harness:string;runtime:string;sourceCommit:string;goSourceCommits:Record<string,string>;status:string;
    counts:{total:number;match:number;mismatch:number;deviations:number;errors:number};
  };
  const c=v.counts;
  if(v.harness!==r.id||v.runtime!==r.language||v.sourceCommit!==r.sourceCommit||
    v.goSourceCommits?.[r.goModule]!==r.gitSha||!['matched','differences'].includes(v.status)||
    !c||![c.total,c.match,c.mismatch,c.deviations,c.errors].every(n=>Number.isSafeInteger(n)&&n>=0)||
    c.errors!==0||c.total<=0||c.match+c.mismatch+c.deviations!==c.total||c.match+c.mismatch===0)
    throw Error('Incomplete or unexpected comparison');
  return {library:r.id,upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,
    cases:c.total,match:c.match,mismatch:c.mismatch,deviations:c.deviations,
    parityPercent:100*c.match/(c.match+c.mismatch),caseResults:[],mode:'live',
    startedAt:new Date(started).toISOString(),completedAt:new Date().toISOString(),durationMs:Date.now()-started,runId};
}

