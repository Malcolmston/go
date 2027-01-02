import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import names from '../git-edge/hosted-repos.json' with {type:'json'}
import {api} from './api.mjs'
const base='https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'
function setup(t){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
 t.after(()=>db.close())
 const log=[],forks=new Set()
 const env={DB:{prepare:q=>({bind:(...v)=>({first:()=>db.prepare(q).get(...v)})})},HOSTED_GIT:{async get(repo){
  return {
   async fork(name,opts){
    log.push(['fork',repo,name,opts])
    assert.ok(names.includes(repo));assert.match(name,/^fork-[0-9a-f]{40}$/)
    assert.ok(!names.includes(name));assert.equal(forks.has(name),false);forks.add(name)
    return {remote:base+name+'.git'}
   },
   async createToken(scope,ttl){assert.ok(forks.has(repo));log.push(['token',repo,scope,ttl]);return {plaintext:'test-only-credential',expiresAt:'2027-01-01T00:15:00Z'}}
  }
 }}}
 const auth=async req=>{
  const token=req.headers.get('authorization')
  if(!token)throw Object.assign(Error('Sign in'),{status:401})
  const id=token.slice(7)
  return {id,scopes:[id==='reader'?'submissions:read':'submissions:write']}
 }
 async function call(name='express',actor=null,data=null,status=200){
  const headers=actor?{authorization:'Bearer '+actor}:{}
  if(data)headers['content-type']='application/json'
  const req=new Request('https://git.goported.com/review/api/'+name+'/social',{headers,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined})
  const res=await api(req,env,{},auth)
  const value=await res.json()
  assert.equal(res.status,status,JSON.stringify(value))
  assert.equal(res.headers.get('cache-control'),'no-store')
  return value
 }
 return {call,log,env,db}
}
test('account-scoped stars are idempotent, public counts are anonymous, only owners can unstar',async t=>{
 const {call}=setup(t)
 assert.deepEqual(await call(),{stars:0,forks:0})
 await call('express',null,{action:'star'},401)
 assert.equal((await call('express','alice',{action:'star',owner:'bob'})).starred,true)
 await call('express','alice',{action:'star'})
 await call('express','bob',{action:'star'})
 assert.deepEqual(await call(),{stars:2,forks:0})
 assert.equal((await call('express','alice',{action:'unstar'})).stars,1)
 assert.equal((await call('express','bob')).starred,true)
 assert.deepEqual(await call('react'),{stars:0,forks:0})
})
test('forks are independent, private, quota bounded and tokens only target the owner fork',async t=>{
 const {call,log}=setup(t)
 await call('express',null,{action:'fork'},401)
 await call('express','reader',{action:'fork'},403)
 await call('express','alice',{action:'fork-token'},404)
 const a=await call('express','alice',{action:'fork',name:'express',owner:'bob'},201)
 assert.equal(a.fork.state,'ready');assert.match(a.fork.remote,/\/fork-[a-f0-9]{40}\.git$/)
 assert.equal(a.forks,1)
 assert.equal((await call('express','alice',{action:'fork'})).fork.remote,a.fork.remote)
 assert.equal(log.length,1)
 assert.equal(log[0][3].defaultBranchOnly,true)
 assert.deepEqual(await call(),{stars:0,forks:1})
 assert.equal((await call('express','bob')).fork,null)
 await call('express','bob',{action:'fork-token',repo:'express'},404)
 const creds=await call('express','alice',{action:'fork-token',repo:'react'})
 assert.equal(creds.remote,a.fork.remote);assert.equal(creds.token,'test-only-credential')
 assert.deepEqual(log[1].slice(2),['write',900])
 assert.deepEqual(log[1][1]+'.git',a.fork.remote.split('/').at(-1))
 for(const name of names.filter(n=>n!=='express').slice(0,4))await call(name,'alice',{action:'fork'},201)
 await call(names.filter(n=>n!=='express')[4],'alice',{action:'fork'},409)
 await call('not-a-repo','alice',{action:'fork'},404)
})
test('uncertain fork creation preserves reservation and does not retry a costly operation',async t=>{
 const {call,env,log}=setup(t)
 env.HOSTED_GIT.get=async()=>({async fork(){log.push('uncertain');throw Error('Timeout')}})
 await call('express','alice',{action:'fork'},503)
 assert.equal((await call('express','alice',{action:'fork'})).fork.state,'creating')
 assert.equal(log.length,1)
 assert.deepEqual(await call(),{stars:0,forks:0})
 await call('express','alice',{action:'fork-token'},404)
})
