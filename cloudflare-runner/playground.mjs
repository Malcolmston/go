// Private service binding only. A fresh Cloudflare microVM handles each
// submitted project. Its immutable image has no credentials; egress is blocked.
// The single durable lease and daily cap are account-wide, not per Worker isolate.
import { DurableObject } from 'cloudflare:workers';
import corpus from '../api/_data/examples.json';
import { parsePlaygroundRequest } from '../src/playgroundRequest.ts';
import { RUN } from './playground-execution.mjs';

const maxBody = 768 * 1024;
const dailyMax = 240;
const deadlineMs = 90_000;
const env = { PATH: '/usr/local/go/bin:/usr/bin:/bin', HOME: '/tmp' };
const json = (body, status=200) => Response.json(body, {status, headers: {'Cache-Control':'no-store', ...(status===429?{'Retry-After':'15'}:{})}});

async function inputFrom(request) {
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/run') return null;
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const chunks = [];
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBody) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const input = JSON.parse(await new Blob(chunks).text());
  const library = input?.library;
  if (typeof library !== 'string' || !Object.hasOwn(corpus.examples, library)) return null;
  const example = corpus.examples[library];
  const project = parsePlaygroundRequest(input, example);
  return project && example.goMod ? {project, example} : null;
}

async function bounded(stream, max) {
  if (!stream) return '';
  const reader = stream.getReader();
  const chunks = [];
  let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>max) { await reader.cancel(); throw Error('Output too large'); }
      chunks.push(value);
    }
    return await new Blob(chunks).text();
  } finally { reader.releaseLock(); }
}

async function execute(container, cmd, signal, options={}) {
  const process=await container.exec(cmd,{env,signal,...options});
  const [stdout,stderr,exitCode]=await Promise.all([
    bounded(process.stdout, 33*1024), bounded(process.stderr, 17*1024), process.exitCode,
  ]);
  return {stdout,stderr,exitCode};
}
async function setup(container,cmd,signal,options={}) {
  const result=await execute(container,cmd,signal,options);
  if(result.exitCode!==0) throw Error('Project preparation failed');
}

// Shared by the public job and the trusted-corpus operator test. ONLY the
// trusted corpus test repeats execution in a VM; untrusted submissions never do.
export async function runProjectInContainer(container,project,example,signal) {
  await setup(container,['/bin/sh','-c','find /opt/ace/project -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; rm -f /tmp/example /tmp/ace-out /tmp/ace-err'],signal);
  const files={...project.files,'go.mod':example.goMod,'go.sum':example.goSum||''};
  for (const [name,content] of Object.entries(files)) {
    const path='/opt/ace/project/'+name;
    const folder=path.slice(0,path.lastIndexOf('/'));
    await setup(container,['/usr/bin/mkdir','-p',folder],signal);
    await setup(container,['/usr/bin/tee',path],signal,{stdin:new Response(content).body,stdout:'ignore'});
  }
  return await execute(container,['/bin/bash','-c',RUN],signal);
}

export const corpusBatchSize=16;
export async function verifyCorpusBatch(container,batch,signal) {
  const ids=Object.keys(corpus.examples).sort();
  const selected=ids.slice(batch*corpusBatchSize,(batch+1)*corpusBatchSize);
  if (!selected.length) throw Error('No such fixed corpus batch');
  const results=[];
  for(const id of selected) {
    const example=corpus.examples[id];
    const marker='gp-verified-'+id;
    const source=example.code+'\nfunc init() { println("'+marker+'") }\n';
    const project=parsePlaygroundRequest({library:id,variant:'project',files:{'main.go':source}},example);
    if (!project || !example.goMod) {results.push({id,ok:false});continue;}
    const result=await runProjectInContainer(container,project,example,signal);
    results.push({id,ok:result.exitCode===0 && result.stderr.split('\n').includes(marker)});
  }
  return {batch,total:ids.length,results};
}

export class PlaygroundSandbox extends DurableObject {
  // At most one job uses the container. An alarm independently destroys the
  // instance on restart or after an interrupted request. Never snapshot or reuse.
  active = false;
  cleanupPromise = null;

  async destroy() {
    if (!this.cleanupPromise) {
      this.cleanupPromise = (async () => {
        const container=this.ctx.container;
        if (!container) throw Error('Container binding unavailable');
        if (container.running || await container.inspect()) await container.destroy();
        if (await container.inspect()) throw Error('Container cleanup incomplete');
      })().finally(() => { this.cleanupPromise=null; });
    }
    await this.cleanupPromise;
  }

  async release() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.delete('lease');
  }

  async fetch(request) {
    let input;
    try { input=await inputFrom(request); } catch { return json({error:'Invalid project.'},400); }
    if (!input) return json({error:'Invalid project.'},400);
    const now=Date.now();
    const day=new Date(now).toISOString().slice(0,10);
    const admitted=await this.ctx.storage.transaction(async tx=>{
      if (await tx.get('lease')) return false;
      const previous=await tx.get('budget');
      const count=previous?.day===day ? previous.count : 0;
      if (count>=dailyMax || (previous?.last && now-previous.last<10_000)) return false;
      await tx.put('lease', now);
      await tx.put('budget',{day,count:count+1,last:now});
      return true;
    });
    if (!admitted) return json({error:'The playground is busy or its daily limit has been reached.'},429);
    this.active=true;
    let result;
    try {
      await this.ctx.storage.setAlarm(now+deadlineMs+15_000);
      const container=this.ctx.container;
      if(!container) throw Error('Container binding unavailable');
      await this.destroy();
      const signal=AbortSignal.any([request.signal,AbortSignal.timeout(deadlineMs)]);
      container.start({image:container.images.playground,instance:'standard-2',enableInternet:false});
      await container.setInactivityTimeout(30_000);
      const execution=await runProjectInContainer(container,input.project,input.example,signal);
      result=json({...execution,timedOut:execution.exitCode===124||execution.exitCode===137,durationMs:Date.now()-now});
    } catch(error) {
      console.warn('Playground execution unavailable',error instanceof Error?error.name:'unknown');
      result=json({error:'Could not complete the isolated Go run.'},503);
    } finally {
      // Do not free the lease if destroy cannot be verified. Alarm retries.
      try {
        await this.destroy();
        await this.release();
      } catch {
        await this.ctx.storage.setAlarm(Date.now()+15_000);
        result=json({error:'The runner is being cleaned up. Try again shortly.'},503);
      } finally { this.active=false; }
    }
    return result;
  }

  async alarm() {
    try {
      await this.destroy();
      if (!this.active) await this.release();
      else await this.ctx.storage.setAlarm(Date.now()+15_000);
    } catch {
      await this.ctx.storage.setAlarm(Date.now()+15_000);
    }
  }
}

