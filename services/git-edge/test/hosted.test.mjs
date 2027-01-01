import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hostedRoute,proxyHosted} from '../src.mjs'
test('public reads only use repo-scoped read credentials, writes require caller auth',async()=>{
  const url='https://git.goported.com/express.git/info/refs?service='
  const read=new Request(url+'git-upload-pack')
  const calls=[]
  const env={HOSTED_GIT:{get:async name=>({createToken:async(scope,ttl)=>{calls.push([name,scope,ttl]);return {plaintext:'mock-token'}}})}}
  const upstream=async(url,options)=>{
    assert.match(url,/\.artifacts\.cloudflare\.net\/git\/goported\/express\.git\/info\/refs/)
    assert.equal(options.headers.get('authorization'),'Bearer mock-token')
    assert.equal(options.redirect,'manual')
    return new Response('mock')
  }
  assert.equal((await proxyHosted(read,env,hostedRoute(read,new URL(read.url)),upstream)).status,200)
  assert.deepEqual(calls,[['express','read',60]])
  const write=new Request(url+'git-receive-pack')
  assert.equal((await proxyHosted(write,env,hostedRoute(write,new URL(write.url)),upstream)).status,401)
  const authenticated=new Request(url+'git-receive-pack',{headers:{authorization:'Bearer caller-token'}})
  const result=await proxyHosted(authenticated,env,hostedRoute(authenticated,new URL(authenticated.url)),async(_,opts)=>{
    assert.equal(opts.headers.get('authorization'),'Bearer caller-token')
    return new Response('mock')
  })
  assert.equal(result.status,200)
  assert.equal(calls.length,1)
  for(const p of ['/go.git/info/refs?service=git-upload-pack','/express.git/info/refs?service=git-upload-pack&other=1','/express.git/config']){
    const u=new URL('https://git.goported.com'+p)
    assert.equal(hostedRoute(new Request(u),u),null)
  }
})

test('compressed Git negotiation bytes and encoding are preserved', async()=>{
 const req=new Request('https://git.goported.com/express.git/git-upload-pack',{method:'POST',headers:{'content-type':'application/x-git-upload-pack-request','content-encoding':'gzip'},body:new Uint8Array([31,139,8,0])})
 const env={HOSTED_GIT:{get:async()=>({createToken:async()=>({plaintext:'mock-token'})})}}
 const result=await proxyHosted(req,env,hostedRoute(req,new URL(req.url)),async(_,opts)=>{
   assert.equal(opts.headers.get('content-encoding'),'gzip')
   assert.deepEqual([...opts.body],[31,139,8,0])
   return new Response('pack')
 })
 assert.equal(result.status,200)
})
