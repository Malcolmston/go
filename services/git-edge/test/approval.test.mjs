import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src.mjs'
import history from '../legacy-versions.json' with {type:'json'}

const module='goported.com/react'
const unapproved='v1.999999.999999'
const env={RATE_LIMITER:{limit:async()=>({success:true})},ARTIFACTS:{get:async()=>null}}
const req=(p,method='GET',base='https://repository.goported.com',bindings=env)=>
  worker.fetch(new Request(base+'/'+module+'/'+p,{method,headers:{'cf-connecting-ip':'127.0.0.1'}}),bindings)

test('unapproved upstream tags neither appear in listings nor reach the public proxy',async t=>{
  const tags=history[module]
  assert.ok(tags.length && !tags.includes(unapproved))
  const upstream=t.mock.method(globalThis,'fetch',async()=>new Response(unapproved))
  for(const base of ['https://registry.goported.com','https://repository.goported.com','https://repositry.goported.com','https://git.goported.com/go']){
    const list=await req('@v/list','GET',base)
    assert.deepEqual(new Set((await list.text()).trim().split('\n')),new Set(tags))
    for(const ext of ['info','mod','zip']) {
      for(const method of ['GET','HEAD']) assert.equal((await req('@v/'+unapproved+'.'+ext,method,base)).status,404)
    }
  }
  assert.equal(upstream.mock.callCount(),0)
})

test('@latest fetches an exact historical .info and rejects a response advertising a new tag',async t=>{
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({Version:unapproved}))
  assert.equal((await req('@latest')).status,502)
  assert.equal(upstream.mock.callCount(),1)
  assert.match(upstream.mock.calls[0].arguments[0],/\/@v\/v[^/]+\.info$/)
})

test('snapshots, frozen history and approved R2 releases form one list with no upstream fallback',async t=>{
  const snapshot='v1.999997.0', approved='v1.999998.0'
  const catalog={schemaVersion:1,repositories:[{name:'react',snapshot:'a'.repeat(64),files:['HEAD','info/refs'],releases:{[module]:[snapshot]}}]}
  const index={schemaVersion:1,modules:{[module]:[approved]}}
  const bindings={...env,ARTIFACTS:{get:async k=>{
    if(k==='catalog/v1.json')return {size:200,json:async()=>catalog}
    if(k==='release-index/v1/catalog.json')return {size:100,json:async()=>index}
    if(k==='modules/'+module+'/'+snapshot+'/release.mod')return {size:4,body:'demo'}
    return null
  }}}
  const upstream=t.mock.method(globalThis,'fetch',async()=>new Response('incorrect fallback'))
  const get=p=>req(p,'GET',undefined,bindings)
  const tags=(await (await get('@v/list')).text()).trim().split('\n')
  assert.deepEqual(new Set(tags),new Set([...history[module],snapshot,approved]))
  assert.equal(await (await get('@v/'+snapshot+'.mod')).text(),'demo')
  assert.equal((await get('@v/'+approved+'.zip')).status,503)
  assert.equal((await get('@latest')).status,503)
  assert.equal((await get('@v/'+unapproved+'.mod')).status,404)
  assert.equal(upstream.mock.callCount(),0)
})
