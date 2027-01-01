// Private, operator-only validation service. There is no user-code, command,
// URL, filesystem-path or environment input. The existing public playground
// stays disabled until the native runner's isolation and cost gates pass.
import { DurableObject } from 'cloudflare:workers';
import examples from '../api/_data/examples.json';
export { PlaygroundSandbox } from './playground.mjs';
import { verifyCorpusBatch, corpusBatchSize } from './playground.mjs';
export { LiveParitySandbox } from './parity.mjs';
import { publicParityCatalog } from './parity.mjs';

const decoder = new TextDecoder();
const env = {
  PATH: '/usr/local/go/bin:/usr/bin:/bin',
  HOME: '/tmp', GOPATH: '/go', GOCACHE: '/opt/ace/cache',
  GOTOOLCHAIN: 'local', GOWORK: 'off', GOPROXY: 'off', GOSUMDB: 'off',
  GOFLAGS: '-mod=readonly', CGO_ENABLED: '0', GOMAXPROCS: '2',
};
async function bounded(stream, limit) {
  if (!stream) return '';
  const reader = stream.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw Error('Verification output exceeds limit');
      chunks.push(value);
    }
    return decoder.decode(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  } finally {
    reader.releaseLock();
  }
}
async function execute(container, cmd, signal, options = {}) {
  const process = await container.exec(cmd, { env, signal, ...options });
  const [stdout, stderr, exitCode] = await Promise.all([
    bounded(process.stdout, 32768), bounded(process.stderr, 16384), process.exitCode,
  ]);
  if (exitCode !== 0) throw Error('Fixed verification command failed');
  return stdout;
}

export class PlaygroundVerification extends DurableObject {
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const match=/^\/verify-corpus\/(0|[1-9][0-9]*)$/.exec(path);
    const batch=match?Number(match[1]):null;
    const validBatch=batch!==null && batch<Math.ceil(Object.keys(examples.examples).length/corpusBatchSize);
    if (request.method !== 'POST' || (path !== '/verify' && !validBatch)) {
      return new Response('Not found', {status:404});
    }
    const now = Date.now();
    const day=new Date(now).toISOString().slice(0,10);
    const allowed = await this.ctx.storage.transaction(async tx => {
      const last = await tx.get('last') || 0;
      if (await tx.get('busy') || now - last < (validBatch?10_000:60_000)) return false;
      if(validBatch) {
        const budget=await tx.get('corpus-budget');
        const count=budget?.day===day?budget.count:0;
        if(count>=12) return false;
        await tx.put('corpus-budget',{day,count:count+1});
      }
      await tx.put('busy', true);
      await tx.put('last', now);
      return true;
    });
    if (!allowed) return new Response('Verification busy', {status:429});
    const container = this.ctx.container;
    let response;
    await this.ctx.storage.setAlarm(now + 100_000);
    const signal = AbortSignal.any([AbortSignal.timeout(80_000), request.signal]);
    try {
      if (!container) throw Error('Missing container binding');
      if (container.running) await container.destroy();
      container.start({image: container.images.playground, instance: 'standard-2', enableInternet: false});
      const goVersion = await execute(container, ['/usr/local/go/bin/go','version'], signal);
      if (validBatch) {
        const verification=await verifyCorpusBatch(container,batch,signal);
        return Response.json({...verification,goVersion:goVersion.trim(),durationMs:Date.now()-now});
      }
      const example = examples.examples.react;
      if (!example || example.library !== 'react' || !example.goMod || !example.goSum || !example.code) throw Error('Missing pinned example');
      // These paths and contents come only from the committed, generated corpus.
      for (const [name, content] of Object.entries({'main.go':example.code,'go.mod':example.goMod,'go.sum':example.goSum})) {
        await execute(container, ['/usr/bin/tee','/opt/ace/project/'+name], signal, {stdin:new Response(content).body, stdout:'ignore'});
      }
      await execute(container, ['/usr/local/go/bin/go','build','-mod=readonly','-o','/tmp/goported-verified-example','.'],signal,{cwd:'/opt/ace/project'});
      const result = await execute(container, ['/tmp/goported-verified-example'],signal,{cwd:'/opt/ace/project'});
      if (result.trim() !== '<p>hello</p>') throw Error('Unexpected example output');
      response = Response.json({ok:true,goVersion:goVersion.trim(),example:'react',verifiedOutput:result.trim(),durationMs:Date.now()-now});
    } catch (error) {
      console.warn('GoPorted fixed verification failed', error instanceof Error ? error.name : 'unknown');
      response = Response.json({ok:false,error:'Verification failed'}, {status:503});
    } finally {
      // A failed destroy leaves the alarm and lease active, preventing reuse.
      if (container?.running) await container.destroy();
      await this.ctx.storage.delete('busy');
      await this.ctx.storage.deleteAlarm();
    }
    return response;
  }
  async alarm() {
    const container = this.ctx.container;
    if (container?.running) await container.destroy();
    await this.ctx.storage.delete('busy');
  }
}

export default {
  async fetch(request, env) {
    const path=new URL(request.url).pathname;
    if(request.method==='GET'&&path==='/parity/catalog') return Response.json({runners:publicParityCatalog()},{headers:{'Cache-Control':'no-store'}});
    if(request.method==='POST'&&(path==='/parity/run'||path.startsWith('/parity/verify/'))) {
      if(!env.PARITY)return new Response('Not found',{status:404});
      return env.PARITY.get(env.PARITY.idFromName('fixed-parity-single-slot')).fetch(request);
    }
    if (request.method === 'POST' && new URL(request.url).pathname === '/run') {
      return env.PLAYGROUND.get(env.PLAYGROUND.idFromName('go-playground-single-slot')).fetch(request);
    }
    if (request.method !== 'POST' || !/^\/verify(?:-corpus\/\d+)?$/.test(new URL(request.url).pathname)) return new Response('Not found',{status:404});
    return env.VERIFICATION.get(env.VERIFICATION.idFromName('fixed-verification')).fetch(request);
  },
};
