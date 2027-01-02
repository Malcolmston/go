import legacy from '../legacy-versions.json' with {type:'json'}
import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src.mjs'
const module='goported.com/react', version='v1.999999.0', hash='a'.repeat(64)
const idx='release-index/v1/catalog.json', prefix='release-content/v1/'
const content=new TextEncoder().encode('approved content')
const receipt={schemaVersion:1,module,version,commit:'1'.repeat(40),sum:'h1:'+'A'.repeat(43)+'=',goModSum:'h1:'+'B'.repeat(43)+'=',files:{zip:{sha256:hash,size:content.length},mod:{sha256:hash,size:content.length},info:{sha256:hash,size:content.length}}}
function object(data) {
 const bytes=data instanceof Uint8Array?data:new TextEncoder().encode(JSON.stringify(data))
 return {size:bytes.length,body:new Response(bytes).body,arrayBuffer:async()=>bytes.buffer,json:async()=>JSON.parse(new TextDecoder().decode(bytes))}
}
function fixture(receiptValue=receipt,index={schemaVersion:1,modules:{[module]:[version]}}) {
 const r2={get:async key=>key===idx?object(index):key===prefix+'receipts/'+module+'/'+version+'.json'&&receiptValue?object(receiptValue):key===prefix+'blobs/'+hash?object(content):null}
 const env={ARTIFACTS:r2,RATE_LIMITER:{limit:async()=>({success:true})}}
 return (p,method='GET')=>worker.fetch(new Request('https://repository.goported.com'+p,{method,headers:{'cf-connecting-ip':'127.0.0.1'}}),env)
}
test('promoted versions are visible through immutable receipts, older proxy versions remain available',async()=>{
 const history=legacy[module], old=history[0]
 const realFetch=globalThis.fetch
 globalThis.fetch=async url=>{
   assert.ok(String(url).startsWith('https://proxy.golang.org/'+module))
   if(String(url).endsWith('/@v/'+old+'.zip'))return new Response('historical public content')
   throw Error('unexpected upstream')
 }
 try {
   const req=fixture()
   const response=await req('/'+module+'/@v/'+version+'.zip')
   assert.equal(response.status,200);assert.equal(await response.text(),'approved content');assert.match(response.headers.get('cache-control'),/immutable/)
   const versions=(await (await req('/'+module+'/@v/list')).text()).trim().split('\n')
   assert.deepEqual(new Set(versions),new Set([...history,version]))
   assert.equal(versions.at(-1),version)
   assert.equal(await (await req('/'+module+'/@v/'+old+'.zip')).text(),'historical public content')
   const latest=await req('/'+module+'/@latest')
   assert.equal(latest.status,200)
   assert.equal(latest.headers.get('x-goported-source'),'published-r2')
   assert.doesNotMatch(latest.headers.get('cache-control'),/immutable/)
   assert.equal((await req('/'+module+'/@v/'+version+'.zip','POST')).status,405)
 } finally {globalThis.fetch=realFetch}
})
test('missing receipt or mismatched content fails closed',async()=>{
 for(const r of [null,{...receipt,version:'v0.4.0'},{...receipt,files:{zip:{sha256:hash,size:1}}}]) {
   assert.equal((await fixture(r)('/'+module+'/@v/'+version+'.zip')).status,503)
 }
})
