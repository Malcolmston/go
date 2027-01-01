import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src.mjs'
const headers={'cf-connecting-ip':'127.0.0.1'}
const RATE_LIMITER={limit:async()=>({success:true})}
const manifest={schemaVersion:1,repositories:[{name:'registry-demo',description:'Demo',snapshot:'a'.repeat(64),files:['HEAD','info/refs'],releases:{'goported.com/registry-demo':['v0.1.0']}}]}
function req(path,options={},env={}){
  const {host='repository.goported.com',...rest}=options
  return worker.fetch(new Request('https://'+host+path,{...rest,headers:{...headers,...rest.headers}}),{RATE_LIMITER,ARTIFACTS:{get:async key=>key==='catalog/v1.json'?{size:1024,json:async()=>manifest}:key.endsWith('/release.mod')?{size:34,body:new Blob(['module goported.com/registry-demo\n']).stream()}:null},...env})
}
test('aliases, inventory, authorized public modules, and local precedence',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push(url);assert.match(url,/^https:\/\/proxy\.golang\.org\/goported\.com\/react\//)
    assert.deepEqual(options.headers,{'accept-encoding':'identity'})
    return new Response('v0.2.0\n')
  })
  for(const host of ['repository.goported.com','repositry.goported.com']){
    const inventory=await(await req('/v1/modules',{host})).json()
    assert.equal(inventory.modules.length,107)
    assert.equal(inventory.modules.find(m=>m.path==='goported.com/registry-demo').source,'published-r2')
    assert.equal(await(await req('/goported.com/react/@v/list',{host})).text(),'v0.2.0\n')
    assert.equal((await req('/goported.com/react/@v/v0.2.0.mod',{host})).headers.get('x-goported-source'),'public-go-proxy')
    assert.equal(await(await req('/goported.com/react/@v/v0.2.0.mod',{host,method:'HEAD'})).text(),'')
    assert.match(await(await req('/goported.com/registry-demo/@v/v0.1.0.mod',{host})).text(),/module goported.com\/registry-demo/)
  }
  const n=calls.length
  for(const path of ['/github.com/other/project/@v/list','/goported.com/unknown/@v/list','/goported.com/react/@v/v2.0.0.mod','/goported.com/react/@v/v0.2.0.zip?url=https://example.org','/goported.com/registry-demo/@v/v0.2.0.zip']){
    assert.equal((await req(path)).status,404)
  }
  assert.equal((await req('/goported.com/react/@v/list',{method:'POST'})).status,405)
  assert.equal((await req('/health',{host:'git.goported.com'})).status,404)
  assert.equal(calls.length,n)
})
test('bounded upstream errors, required rate limiting and unhealthy catalog',async t=>{
  let status=410
  t.mock.method(globalThis,'fetch',async()=>new Response('error',{status}))
  const path='/goported.com/axios/@v/v0.1.0.zip'
  assert.equal((await req(path)).status,404)
  status=429;assert.equal((await req(path)).status,429)
  status=500;assert.equal((await req(path)).status,502)
  assert.equal((await req(path,{}, {RATE_LIMITER:{limit:async()=>({success:false})}})).status,429)
  assert.equal((await req(path,{}, {ARTIFACTS:{get:async()=>{throw Error('unavailable')}}})).status,503)
})
