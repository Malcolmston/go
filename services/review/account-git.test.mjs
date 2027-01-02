import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRepository,headSHA,inspectRepo,prepareCommit,pushCommit} from './account-git.mjs'

const name='personal-0123456789abcdef0123456789abcdef'
const input={base:null,handle:'lee-1',path:'README.md',content:'Hello, 世界!\n',message:'Start here',timestamp:1798947500}
const identity='lee-1 <lee-1@users.noreply.goported.com> 1798947500 +0000'

// Native Git consumes the pack, checks the old ID and resolves every object.
// No hosted service or existing working tree participates in the test.
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'gp-account-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const run=(args,input)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{
    cwd:root,input,stdio:['pipe','pipe','pipe'],
    env:{PATH:process.env.PATH,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'}
  })
  const git=(...args)=>run(args).toString().trim()
  git('init','--quiet','--bare','--object-format=sha1','-b','main')
  const state={gets:0,disposed:0,revoked:[],writes:0}
  const repo={
    [Symbol.dispose]() {state.disposed++},
    async listRefs({prefix,limit}) {
      const refs=git('for-each-ref','--format=%(refname) %(objectname)',prefix).split('\n')
        .filter(Boolean).map(line=>{const [name,hash]=line.split(' ');return {name,hash}})
      return {refs:refs.slice(0,limit)}
    },
    async readTree({ref,recursive,limit,maxDepth}) {
      assert.equal(recursive,true)
      assert.equal(limit,1000)
      assert(maxDepth>=8)
      const entries=git('ls-tree','-rtl',ref).split('\n').filter(Boolean).map(line=>{
        const [meta,path]=line.split('\t'), [mode,type,hash,size]=meta.split(/\s+/)
        return {mode,type,hash,size:Number(size),path,name:path.split('/').at(-1)}
      })
      return {entries,truncated:false}
    },
    async readFile({ref,path}) {return new Blob([run(['cat-file','blob',ref+':'+path])])},
    async createToken(scope,ttl) {
      assert.equal(scope,'write')
      assert.equal(ttl,60)
      return {plaintext:'fixture-only',id:'temporary'}
    },
    async revokeToken(id) {state.revoked.push(id);return true}
  }
  const env={HOSTED_GIT:{
    async create(id,opts) {
      assert.equal(id,name)
      assert.equal(opts.setDefaultBranch,'main')
      return {name:id,defaultBranch:'main',token:'initial'}
    },
    async get(id) {state.gets++;assert.equal(id,name);return repo}
  }}
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    state.writes++
    assert.equal(url,'https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'+name+'.git/git-receive-pack')
    assert.equal(opts.redirect,'manual')
    assert.equal(opts.method,'POST')
    assert.equal(opts.headers.authorization,'Bearer fixture-only')
    if (state.beforePush) state.beforePush()
    if (state.response) return state.response()
    return new Response(run(['receive-pack','--stateless-rpc',root],opts.body))
  })
  const prepare=opts=>prepareCommit(env,name,{...input,...opts})
  const push=prepared=>pushCommit(env,name,prepared)
  return {env,git,repo,state,prepare,push}
}

test('private repo starts empty and receives the exact signed SHA with account attribution',async t=>{
  const {env,state,git,prepare,push}=fixture(t)
  assert.deepEqual(await createRepository(env,name),{name})
  assert.deepEqual(state.revoked,['initial'])
  assert.deepEqual(await inspectRepo(env,name),{sha:null,files:[]})
  const first=await prepare()
  assert.deepEqual({...first},{sha:first.sha})
  assert.equal((await prepare({base:''})).sha,first.sha)
  for (const change of [{path:'other'},{content:'different'},{message:'different'},{handle:'other'},{timestamp:1800000000}])
    assert.notEqual((await prepare(change)).sha,first.sha)
  assert.equal(state.writes,0)
  assert.equal(await headSHA(env,name),null)
  assert.equal(await push(first),first.sha)
  assert.deepEqual(state.revoked,['initial','temporary'])
  assert.equal(await headSHA(env,name),first.sha)
  assert.equal(git('cat-file','commit','main'),'tree '+git('rev-parse','main^{tree}')+'\nauthor '+identity+
    '\ncommitter '+identity+'\n\nStart here')
  assert.deepEqual(await inspectRepo(env,name,null,input.path),{sha:first.sha,files:['README.md'],content:input.content})
  assert.equal(state.disposed,state.gets)
})

test('nested edits preserve sibling files, Git sorting, pinned views and exact UTF-8 contents',async t=>{
  const {env,git,prepare,push}=fixture(t)
  let base=null
  const names=new Set()
  for (const [path,content] of [
    ['go.mod','module example.test/myrepo\n'],['cmd.go',''],['cmd/cli/main.go','package main\n'],
    ['cmd/cli/go.sum','\uFEFFα\n'],['cmd/other/file','a'.repeat(32768)],['cmd/cli/main.go','package main\nfunc main() {}\n']
  ]) {
    const prepared=await prepare({base,path,content})
    assert.equal(await push(prepared),prepared.sha)
    if (base) assert.equal(git('rev-parse','HEAD^'),base)
    base=prepared.sha
    names.add(path)
    assert.deepEqual(await inspectRepo(env,name,base,path),{sha:base,files:[...names].sort(),content})
  }
  const previous=git('rev-parse','HEAD^')
  assert.equal((await inspectRepo(env,name,previous,'cmd/cli/main.go')).content,'package main\n')
  assert.equal((await inspectRepo(env,name,null,'cmd/other/file')).content,'a'.repeat(32768))
  assert.equal(git('fsck','--strict'),'')
  await assert.rejects(inspectRepo(env,name,base,'no-such-file'),{status:404})
  await assert.rejects(prepare({base,path:'cmd'}),{status:409})
  await assert.rejects(prepare({base,path:'go.mod/go.sum'}),{status:409})
  await assert.rejects(prepare({base,path:'CMD/other/file'}),{status:409})
  await assert.rejects(prepare({base,path:'cmd.go',content:''}),{status:409})
})

test('strict repository and file boundaries reject unsafe and forged inputs',async t=>{
  const {env,state,prepare,push}=fixture(t)
  for (const id of ['uuid','goported','personal-uuid',name+'/extra',name+'.git','../'+name,undefined]) {
    await assert.rejects(createRepository(env,id),{status:404})
    await assert.rejects(prepareCommit(env,id,input),{status:404})
    await assert.rejects(inspectRepo(env,id),{status:404})
  }
  assert.equal(state.gets,0)
  for (const path of ['.git/config','foo/.GIT','a//b','a/../b','foo\\bar','/root','a/./b','a/.','a/b.',
      'nul.ini','folder/aux','x\0','dir/'.repeat(8)+'x','',null]) {
    await assert.rejects(prepare({path}),{status:400})
  }
  for (const bad of [{base:'main'},{base:'0'.repeat(40)},{timestamp:1.2},{message:'\n\n'},{message:'x\nb'},
      {handle:'lee <spoof@example.test>'},{content:'\0'},{content:'unpaired \udfff'}])
    await assert.rejects(prepare(bad),{status:400})
  await assert.rejects(prepare({content:'é'.repeat(16385)}),{status:413})
  await assert.rejects(inspectRepo(env,name,'HEAD'),{status:400})
  const prepared=await prepare()
  await assert.rejects(push({...prepared}),{status:400})
  await assert.rejects(pushCommit(env,'personal-'+'1'.repeat(32),prepared),{status:400})
  assert.equal(state.writes,0)
})

test('ref changes during submission and stale or replayed requests cannot overwrite main',async t=>{
  const {env,git,state,push,prepare}=fixture(t)
  const stale=await prepare()
  const v1=await push(await prepare({content:'first'}))
  await assert.rejects(push(stale),{status:409})
  await assert.rejects(prepare(),{status:409})
  const next=await prepare({base:v1,content:'second'})
  const v2=await push(next)
  await assert.rejects(push(next),{status:409})
  const v3=await prepare({base:v2,content:'third'})
  // Simulate a concurrent branch change *after* listRefs and before Git CAS.
  state.beforePush=()=>git('update-ref','refs/heads/main',v1,v2)
  await assert.rejects(push(v3),{status:409})
  assert.equal(await headSHA(env,name),v1)
  assert.equal(state.writes,3)
  assert.equal(state.revoked.length,3)
})

test('partial or unsupported tree entries fail closed, and the file cap permits edits',async t=>{
  const {repo,push,prepare}=fixture(t)
  const base=await push(await prepare())
  for (const patch of [{truncated:true},{incomplete:true},{cursor:'next'}]) {
    repo.readTree=async()=>({entries:[],...patch})
    await assert.rejects(prepare({base,content:'new'}),{status:503})
  }
  const entry={type:'blob',mode:'100644',name:'a',path:'a',hash:'1'.repeat(40)}
  repo.readTree=async()=>({entries:[{...entry,type:'symlink',mode:'120000'}]})
  await assert.rejects(prepare({base}),{status:422})
  repo.readTree=async()=>({entries:Array.from({length:100},(_,i)=>({...entry,path:'f'+i,name:'f'+i}))})
  await assert.rejects(prepare({base}),{status:422})
  await prepare({base,path:'f0'})
})

test('transport errors are sanitized, scoped credentials revoked and false reports rejected',async t=>{
  const {env,state,prepare,push}=fixture(t)
  const commit=await prepare()
  state.response=()=>{throw Error('fixture-only')}
  await assert.rejects(push(commit),{status:502,message:'Hosted Git temporarily unavailable.'})
  state.response=()=>new Response('unpack ok\nok refs/heads/main\n')
  await assert.rejects(push(commit),{status:409})
  state.response=()=>new Response('000eunpack ok\n0017ok refs/heads/main\n0000')
  await assert.rejects(push(commit),{status:409})
  assert.equal(await headSHA(env,name),null)
  assert.deepEqual(state.revoked,['temporary','temporary','temporary'])
  assert.equal(state.disposed,state.gets)
  env.HOSTED_GIT.create=async()=>{throw Object.assign(Error('fixture-only'),{code:'ALREADY_EXISTS'})}
  await assert.rejects(createRepository(env,name),{status:409,message:'Repository already exists.'})
})
