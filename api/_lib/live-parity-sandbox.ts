import { Sandbox } from '@vercel/sandbox';
import type { LiveRunner, LiveResult } from './live-parity';
import { runCloudflareParity } from './live-parity-cloudflare';

// Every request clones an already warmed, immutable language snapshot. No
// credentials, request text or user-selected command enter the isolated VM.
export async function runSandbox(r:LiveRunner,signal:AbortSignal,stage:(stage:string)=>void):Promise<LiveResult>{
  if(r.provider==='cloudflare')return runCloudflareParity(r,signal,stage);
  if(!r.snapshotId || !r.language || !r.sourceCommit || Date.parse(r.expiresAt??'')<=Date.now())throw Error('unprepared sandbox');
  const started=Date.now(),runId=crypto.randomUUID(),abort=new AbortController();
  const cancel=()=>abort.abort();
  const timer=setTimeout(cancel,100_000);
  signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted)cancel();
  let sandbox:Sandbox|undefined;
  try{
    stage('preparing');
    sandbox=await Sandbox.create({source:{type:'snapshot',snapshotId:r.snapshotId},networkPolicy:'deny-all',
      persistent:false,timeout:120_000,resources:{vcpus:2},signal:abort.signal});
    stage('running');
    const command=await sandbox.runCommand({cmd:'python3',args:['scripts/live-parity/sandbox_driver.py',r.language,r.id],
      cwd:'/vercel/sandbox/repo',timeoutMs:85_000,signal:abort.signal});
    if(command.exitCode!==0)throw Error('sandbox comparison incomplete');
    stage('comparing');
    const blob=await sandbox.readFileToBuffer({path:'/tmp/live-parity-output/'+r.id+'/verification.json'},{signal:abort.signal});
    if(!blob||blob.length>128*1024)throw Error('missing verification');
    const v=JSON.parse(blob.toString('utf8'));
    if(v.harness!==r.id||v.runtime!==r.language||v.sourceCommit!==r.sourceCommit||
       v.goSourceCommits?.[r.goModule]!==r.gitSha||!['matched','differences'].includes(v.status))throw Error('unexpected run identity');
    const log=await sandbox.readFileToBuffer({path:'/tmp/live-parity-output/'+r.id+'/run.log'},{signal:abort.signal});
    if(!log||log.length>16*1024*1024)throw Error('missing or oversized execution evidence');
    // Some legacy harnesses counted a dead subprocess as an ordinary mismatch.
    // A closed pipe, failed transport or identity mismatch is not a comparison.
    if(/(?:upstream runner:|go runner:|reply id mismatch:|runner closed its output|broken pipe|ModuleNotFoundError:|cannot load such file --)/i.test(log.toString('utf8')))
      throw Error('comparison subprocess failed');
    const c=v.counts;
    if(!c||!['total','match','mismatch','deviations','errors'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||
       c.errors!==0||c.total<=0||c.match+c.mismatch+c.deviations!==c.total||c.match+c.mismatch===0)throw Error('invalid comparison counts');
    // Older harnesses do not publish a full row for every successful case.
    // Never invent details; the UI explicitly labels aggregate-only results.
    return {library:r.id,upstream:r.upstream,goModule:r.goModule,gitSha:r.gitSha,cases:c.total,
      match:c.match,mismatch:c.mismatch,deviations:c.deviations,parityPercent:100*c.match/(c.match+c.mismatch),
      caseResults:[],startedAt:new Date(started).toISOString(),completedAt:new Date().toISOString(),
      durationMs:Date.now()-started,runId,mode:'live'};
  }finally{
    clearTimeout(timer);signal.removeEventListener('abort',cancel);
    if(sandbox)await sandbox.stop().catch(()=>{/* VM timeout remains the hard ceiling */});
  }
}
