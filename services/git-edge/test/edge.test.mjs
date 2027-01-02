import legacy from '../legacy-versions.json' with {type:'json'}
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import worker, { parseCatalog } from '../src.mjs'

const execute=promisify(execFile)
const here=path.dirname(fileURLToPath(import.meta.url))
const GIT='git.goported.com', REG='registry.goported.com'
const RATE_LIMITER={limit:async()=>({success:true})}
const ipHeaders={'cf-connecting-ip':'127.0.0.1'}
async function fixture(t) {
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'goported-edge-test-'))
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
  const stage=path.join(tmp,'stage')
  await execute(process.execPath,[path.join(here,'../scripts/build-demo.mjs'),stage])
  const base=path.join(stage,'objects')
  const r2={get: async key=>{
    let bytes
    try{bytes=await fs.readFile(path.join(base,key))}catch(e){if(e.code==='ENOENT')return null;throw e}
    return {
      size:bytes.length,body:bytes,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),httpEtag:'"'+createHash('sha256').update(bytes).digest('hex')+'"',
      json:async()=>JSON.parse(bytes.toString('utf8'))
    }
  }}
  async function req(host,p,options={}){return worker.fetch(new Request(`https://${host}${p}`,{...options,headers:{...ipHeaders,...options.headers}}),{ARTIFACTS:r2,RATE_LIMITER})}
  return {tmp,stage,base,r2,req}
}
async function localHTTP(t,r2,host){
  const server=createServer(async (req,res)=>{
    try{
      const request=new Request('http://'+host+req.url,{method:req.method,headers:{...req.headers,...ipHeaders}})
      const response=await worker.fetch(request,{ARTIFACTS:r2,RATE_LIMITER})
      res.writeHead(response.status,Object.fromEntries(response.headers))
      if(req.method==='HEAD'||response.body===null)res.end()
      else res.end(Buffer.from(await response.arrayBuffer()))
    }catch(e){res.writeHead(500);res.end('Adapter error')}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}
test('curated catalog, vanity, Git read-only allowlist and Go proxy endpoints',async t=>{
  const {req,base}=await fixture(t)
  const meta=await (await req(GIT,'/v1/repositories/registry-demo')).json()
  assert.deepEqual(meta.modules,['goported.com/registry-demo'])
  assert.equal(meta.gitUrl,'https://git.goported.com/registry-demo.git')
  assert.ok(!('snapshot' in meta))
  assert.deepEqual(await (await req(REG,'/v1/repositories')).json(),{repositories:[meta]})
  assert.match(await (await req(GIT,'/registry-demo/subpackage?go-get=1')).text(),/goported.com\/registry-demo git https:\/\/git.goported.com\/registry-demo.git/)
  const gitRefs=await req(GIT,'/registry-demo.git/info/refs?service=git-upload-pack')
  assert.equal(gitRefs.headers.get('content-type'),'text/plain; charset=utf-8')
  assert.match(gitRefs.headers.get('cache-control'),/no-transform/)
  assert.match((await req(GIT,'/registry-demo.git/objects/info/packs')).headers.get('cache-control'),/no-transform/)
  assert.equal((await req(GIT,'/registry-demo.git/info/refs?service=git-receive-pack')).status,404)
  assert.equal((await req(GIT,'/registry-demo.git/git-receive-pack',{method:'POST'})).status,405)
  assert.equal((await req(GIT,'/registry-demo.git/config')).status,404)
  assert.equal((await req(GIT,'/nonexistent.git/HEAD')).status,404)
  assert.equal((await req(GIT,'/catalog/v1.json')).status,404)
  assert.equal((await req(REG,'/goported.com/unknown/@v/list')).status,404)
  assert.equal((await req(REG,'/goported.com/registry-demo/@v/v0.2.0.zip')).status,404)
  assert.equal(await (await req(REG,'/goported.com/registry-demo/@v/list')).text(),'v0.1.0\n')
  assert.equal((await (await req(REG,'/goported.com/registry-demo/@latest')).json()).Version,'v0.1.0')
  for(const ext of ['info','mod','zip']){
    const r=await req(REG,`/goported.com/registry-demo/@v/v0.1.0.${ext}`)
    assert.equal(r.status,200)
    assert.match(r.headers.get('cache-control'),/immutable/)
    assert.match(r.headers.get('cache-control'),/no-transform/)
    assert.equal((await req(REG,`/goported.com/registry-demo/@v/v0.1.0.${ext}`,{method:'HEAD'})).status,200)
    assert.equal((await req(REG,`/goported.com/registry-demo/@v/v0.1.0.${ext}`,{headers:{'if-none-match':r.headers.get('etag')}})).status,304)
  }
  // Private R2 objects that are not part of the published index remain inaccessible.
  await fs.mkdir(path.join(base,'modules/goported.com/registry-demo/v0.2.0'),{recursive:true})
  await fs.writeFile(path.join(base,'modules/goported.com/registry-demo/v0.2.0/release.zip'),'unapproved')
  assert.equal((await req(REG,'/goported.com/registry-demo/@v/v0.2.0.zip')).status,404)
})
test('malformed publication manifests fail closed',async()=>{
  assert.throws(()=>parseCatalog({schemaVersion:1,repositories:[{name:'../escape'}]}))
  assert.throws(()=>parseCatalog({schemaVersion:1,repositories:[{name:'safe',snapshot:'a'.repeat(64),files:['HEAD','info/refs','config']}]}))
  const res=await worker.fetch(new Request('https://git.goported.com/v1/repositories',{headers:ipHeaders}),{ARTIFACTS:{get:async()=>({size:10,json:async()=>({schemaVersion:2})})},RATE_LIMITER})
  assert.equal(res.status,503)
})
test('actual native Git clone and ls-remote over dumb HTTP',async t=>{
  const {r2,tmp}=await fixture(t)
  const url=await localHTTP(t,r2,GIT)
  const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0'}
  const remote=await execute('git',['ls-remote',url+'/registry-demo.git'],{env})
  assert.match(remote.stdout,/refs\/tags\/v0\.1\.0/)
  const clone=path.join(tmp,'clone')
  await execute('git',['clone',url+'/registry-demo.git',clone],{env})
  const text=await fs.readFile(path.join(clone,'demo.go'),'utf8')
  assert.match(text,/Hello from GoPorted!/)
  await execute('git',['fsck','--full'],{cwd:clone,env})
})
async function stageUppercasePrerelease(base){
  const module='goported.com/registry-demo', oldVersion='v0.1.0', version='v0.2.0-RC.1'
  const original=path.join(base,'modules',module,oldVersion)
  const destination=path.join(base,'modules',module,version)
  await fs.mkdir(destination,{recursive:true})
  await fs.copyFile(path.join(original,'release.mod'),path.join(destination,'release.mod'))
  await fs.writeFile(path.join(destination,'release.info'),JSON.stringify({Version:version,Time:'2027-01-01T00:00:00Z'}))
  await execute('python3',['-c',`
import sys,zipfile
src,dst,old,new=sys.argv[1:]
with zipfile.ZipFile(src) as source,zipfile.ZipFile(dst,'w',compression=zipfile.ZIP_DEFLATED) as target:
  for name in source.namelist():
    assert old in name
    target.writestr(name.replace(old,new,1),source.read(name))
`,path.join(original,'release.zip'),path.join(destination,'release.zip'),module+'@'+oldVersion+'/',module+'@'+version+'/'])
  const catalogFile=path.join(base,'catalog/v1.json')
  const c=JSON.parse(await fs.readFile(catalogFile,'utf8'))
  c.repositories[0].releases[module].push(version)
  await fs.writeFile(catalogFile,JSON.stringify(c))
  return version
}
test('canonical Go escaped prerelease filenames are supported and malformed escapes fail closed',async t=>{
  const {base,req}=await fixture(t)
  const version=await stageUppercasePrerelease(base)
  const escaped='v0.2.0-!r!c.1'
  assert.match(await (await req(REG,'/goported.com/registry-demo/@v/list')).text(),new RegExp(version.replaceAll('.','\\.')))
  for(const ext of ['info','mod','zip']){
    assert.equal((await req(REG,`/goported.com/registry-demo/@v/${escaped}.${ext}`)).status,200)
    assert.equal((await req(REG,`/goported.com/registry-demo/@v/${escaped.replaceAll('!','%21')}.${ext}`)).status,200)
    assert.equal((await req(GIT,`/go/goported.com/registry-demo/@v/${escaped}.${ext}`)).status,200)
  }
  for(const bad of [version,'v0.2.0-!','v0.2.0-!R','v0.2.0-!!r','v0.2.0-!1','v0.2.0-%2521r%21c.1','v0.2.0-%2f!r','../'+escaped]){
    assert.equal((await req(REG,`/goported.com/registry-demo/@v/${bad}.info`)).status,404)
  }
})
test('actual Go module download and module checksum via standard HTTP GOPROXY',async t=>{
  const result=spawnSync('go',['version'],{encoding:'utf8'})
  if(result.status!==0||!/^go version go/.test(result.stdout??'')){t.skip('Go compiler not available in this environment');return}
  const {r2,tmp,base}=await fixture(t)
  const prerelease=await stageUppercasePrerelease(base)
  const url=await localHTTP(t,r2,REG)
  const env={...process.env,GOENV:'off',GOWORK:'off',GOFLAGS:'-modcacherw',GO111MODULE:'on',GOPROXY:url,GOSUMDB:'off',GONOPROXY:'none',GONOSUMDB:'none',GOTOOLCHAIN:'local',GOMODCACHE:path.join(tmp,'modcache'),GOCACHE:path.join(tmp,'cache')}
  for(const version of ['v0.1.0',prerelease]){
    const output=await execute('go',['mod','download','-json','goported.com/registry-demo@'+version],{cwd:tmp,env})
    const info=JSON.parse(output.stdout)
    assert.equal(info.Path,'goported.com/registry-demo')
    assert.equal(info.Version,version)
    assert.match(info.Sum,/^h1:/)
    assert.match(info.GoModSum,/^h1:/)
    assert.match(await fs.readFile(path.join(info.Dir,'demo.go'),'utf8'),/Hello from GoPorted!/)
  }
})

test('rate limit is fail-closed and health checks the catalog',async()=>{
  const request=new Request('https://git.goported.com/health',{headers:ipHeaders})
  const ARTIFACTS={get:async()=>null}
  assert.equal((await worker.fetch(request,{ARTIFACTS})).status,503)
  assert.equal((await worker.fetch(new Request('https://git.goported.com/health'),{ARTIFACTS,RATE_LIMITER})).status,503)
  const denied=await worker.fetch(request,{ARTIFACTS,RATE_LIMITER:{limit:async({key})=>{assert.equal(key,'127.0.0.1');return {success:false}}}})
  assert.equal(denied.status,429)
  assert.equal(denied.headers.get('retry-after'),'60')
  assert.equal((await worker.fetch(request,{ARTIFACTS,RATE_LIMITER:{limit:async()=>{throw Error("Unavailable")}}})).status,503)
  const health=await (await worker.fetch(request,{ARTIFACTS,RATE_LIMITER})).json()
  assert.equal(health.catalog,'empty')
  assert.equal(health.repositories,0)
  assert.equal((await worker.fetch(request,{ARTIFACTS:{get:async()=>{throw Error('Unavailable')}},RATE_LIMITER})).status,503)
})

test('repository host aliases serve approved modules without becoming an open proxy', async t => {
  const {req}=await fixture(t)
  const calls=[]
  const history=legacy['goported.com/react']
  const version=history[0]
  const mod='/goported.com/react/@v/'+version+'.mod'
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,options})
    assert.match(url,/^https:\/\/proxy\.golang\.org\/goported\.com\/react\//)
    assert.deepEqual(options.headers,{'accept-encoding':'identity'})
    assert.ok(!url.endsWith('/list')&&!url.endsWith('/@latest'))
    const selected=url.split('/@v/')[1].replace(/\.(mod|info)$/,'')
    assert.ok(history.includes(selected))
    return new Response(url.endsWith('.mod')?'module goported.com/react\n':JSON.stringify({Version:selected}),{status:200})
  })
  for(const host of ['repository.goported.com','repositry.goported.com',REG]){
    const inventory=await (await req(host,'/v1/modules')).json()
    assert.equal(inventory.modules.find(m=>m.path==='goported.com/react').source,'public-go-proxy')
    assert.equal(inventory.modules.find(m=>m.path==='goported.com/registry-demo').source,'published-r2')
    assert.equal(inventory.modules.length,107)
    assert.deepEqual(new Set((await (await req(host,'/goported.com/react/@v/list')).text()).trim().split('\n')),new Set(history))
    assert.equal((await req(host,'/goported.com/react/@latest')).headers.get('x-goported-source'),'public-go-proxy')
    assert.match(await (await req(host,mod)).text(),/^module goported.com\/react/)
    assert.equal(await (await req(host,mod,{method:'HEAD'})).text(),'')
    assert.equal((await req(host,'/goported.com/registry-demo/@v/v0.1.0.zip')).status,200)
  }
  const n=calls.length
  for(const path of ['/github.com/other/repo/@v/list','/goported.com/unknown/@v/list','/goported.com/react/@v/v2.0.0.mod','/goported.com/react/@v/not-a-version.zip','/goported.com/react/@v/v0.2.0.zip?url=https://example.org','/goported.com/registry-demo/@v/v9.0.0.zip']){
    assert.equal((await req('repository.goported.com',path)).status,404)
  }
  assert.equal(calls.length,n)
  assert.equal((await req('repository.goported.com','/goported.com/react/@v/list',{method:'POST'})).status,405)
  assert.equal(calls.length,n)
})

test('proxy upstream failures preserve status and do not claim a successful download', async t => {
  const {req}=await fixture(t)
  let status=410
  t.mock.method(globalThis,'fetch',async()=>new Response('upstream error',{status,headers:{'retry-after':'20'}}))
  const path='/goported.com/axios/@v/'+legacy['goported.com/axios'][0]+'.zip'
  assert.equal((await req('repository.goported.com',path)).status,404)
  status=429
  const limited=await req('repository.goported.com',path)
  assert.equal(limited.status,429)
  assert.equal(limited.headers.get('retry-after'),'20')
  status=500
  assert.equal((await req('repository.goported.com',path)).status,502)
})
