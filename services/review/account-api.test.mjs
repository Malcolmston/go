import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {accountAPI} from './account-api.mjs'

const origin='https://git.goported.com'
const alice={id:crypto.randomUUID(),handle:'alice'}
const bob={id:crypto.randomUUID(),handle:'bob'}
const maintainer={id:'maintainer',scopes:['submissions:review']}
const summary='A small example package for review.'
const reject=status=>{throw Object.assign(Error('Fixture denied request.'),{status})}

// Keep SQL, HTTP routing and state transitions real. The other account tests
// exercise the authenticator and Git transport separately.
function fixture(t) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  for (const file of ['account-auth.sql','account-store.sql'])
    db.exec(readFileSync(new URL(file,import.meta.url),'utf8'))
  for (const {id,handle} of [alice,bob])
    db.prepare('INSERT INTO git_accounts VALUES(?,?,?,?,0,0)').run(id,handle,'key-'+id,'public-'+id)
  const DB={
    prepare(query) {
      const st=db.prepare(query)
      return {bind:(...args)=>({
        first:()=>st.get(...args)??null,
        all:()=>({results:st.all(...args)}),
        run:()=>st.run(...args)
      })}
    },
    async batch(ops) {
      db.exec('BEGIN')
      try {
        const results=ops.map(op=>op.all())
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }
  const remotes=new Map()
  const git={
    createRepository(env,name) {
      assert.match(name,/^personal-[a-f0-9]{32}$/)
      assert(!remotes.has(name))
      remotes.set(name,{head:null,trees:new Map()})
    },
    headSHA(env,name) {return remotes.get(name).head},
    prepareCommit(env,name,input) {
      const sha=createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0,40)
      return {sha,input}
    },
    pushCommit(env,name,{sha,input}) {
      const remote=remotes.get(name)
      if (remote.head!==input.base) reject(409)
      const tree=new Map(remote.trees.get(remote.head))
      tree.set(input.path,input.content)
      remote.trees.set(sha,tree)
      remote.head=sha
      return sha
    },
    inspectRepo(env,name,sha,path) {
      const tree=remotes.get(name).trees.get(sha)
      if (!tree || (path!=null && !tree.has(path))) reject(404)
      return {sha,files:[...tree.keys()],content:tree.get(path)}
    }
  }
  const challenges=new Map()
  const auth={
    beginSignature(env,user,payload) {
      const challengeId=crypto.randomUUID()
      challenges.set(challengeId,{payload,owner:user.id})
      return {challengeId}
    },
    verifySignature(env,user,payload,challengeId,credential) {
      const expected=challenges.get(challengeId)
      challenges.delete(challengeId)
      if (expected?.owner!==user.id || credential!==user.id) reject(403)
      if (expected.payload!==payload) reject(409)
      return {payload,accountId:user.id,handle:user.handle,publicKey:'public-'+user.id}
    },
    verifyProof(proof,payload,identity) {
      return proof.payload===payload && proof.accountId===identity.id &&
        proof.handle===identity.handle && proof.publicKey===identity.publicKey
    }
  }
  async function api(path,{user=alice,body,status=200,reviewer,site=origin}={}) {
    const req=new Request(origin+'/review/account/api/'+path,{
      method:body?'POST':'GET',body:JSON.stringify(body),
      headers:{origin:site,'content-type':'application/json'}
    })
    const res=await accountAPI(req,{DB},git,{...auth,account:()=>user},()=>reviewer||reject(401))
    const result=await res.json()
    assert.equal(res.status,status,path+' '+JSON.stringify(result))
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    return result
  }
  const review=(path='',body,status=200,reviewer=maintainer)=>api('review'+path,{body,status,reviewer})
  async function create(user=alice,name='demo-kit') {
    const {repo}=await api('repos',{body:{name},user,status:201})
    return {...repo,user,url:'repos/'+repo.id}
  }
  async function sign(repo,path='go.mod',content='module goported.com/'+repo.name+'\n') {
    const body={path,content,base:repo.sha,message:'Add '+path,handle:'spoofed'}
    const options=await api(repo.url+'/commit/options',{user:repo.user,body})
    return {...body,...options,credential:repo.user.id}
  }
  async function commit(repo,path,content) {
    const body=await sign(repo,path,content)
    const {sha}=await api(repo.url+'/commit/finish',{user:repo.user,body})
    assert.equal(sha,body.sha)
    repo.sha=sha
    return sha
  }
  const submit=(repo,status=201,sha=repo.sha)=>api(repo.url+'/verify',{user:repo.user,body:{sha,summary},status})
  return {api,db,git,remotes,create,commit,sign,submit,review}
}

test('private owner scope, reserved module names, per-user quotas and provisioning cleanup',async t=>{
  const {api,git,create,db,remotes}=fixture(t)
  await api('repos',{body:{name:'demo-kit'},user:null,status:401})
  await api('repos',{body:{name:'demo-kit'},site:'https://example.test',status:403})
  for (const name of ['api','ajv','goported-staging']) await api('repos',{body:{name},status:409})
  for (const name of ['a','Bad','.git','ab/def','ab-']) await api('repos',{body:{name},status:400})
  const original=git.createRepository
  git.createRepository=()=>reject(409)
  await api('repos',{body:{name:'retry'},status:409})
  assert.equal(db.prepare('SELECT count(*) n FROM personal_repos').get().n,0)
  git.createRepository=original
  const repo=await create()
  await api('repos',{body:{name:repo.name},status:409})
  assert.deepEqual((await api('me',{user:bob})).repos,[])
  for (const path of ['', '?path=go.mod','/proof/'+'a'.repeat(40)])
    await api(repo.url+path,{user:bob,status:404})
  for (const path of ['/commit/options','/commit/finish','/verify'])
    await api(repo.url+path,{body:{},user:bob,status:404})
  const second=await create(bob)
  assert.notEqual(repo.id,second.id)
  for (let i=1;i<5;i++) await create(alice,'extra-'+i)
  await api('repos',{body:{name:'over-quota'},status:409})
  assert.equal((await api('me')).repos.length,5)
  assert.equal(remotes.size,6)
})

test('signatures cover immutable revision inputs, author is the session owner and stale edits fail',async t=>{
  const {api,create,commit,sign,remotes,db}=fixture(t)
  const repo=await create()
  const finish=repo.url+'/commit/finish'
  for (const changes of [{content:'other'},{message:'other'},{path:'other'},{timestamp:1}]) {
    const signed=await sign(repo)
    await api(finish,{body:{...signed,...changes},status:409})
  }
  await api(finish,{body:{...await sign(repo),credential:bob.id},status:403})
  assert.equal([...remotes.values()][0].head,null)
  assert.equal(db.prepare('SELECT count(*) n FROM signed_commits').get().n,0)
  const stale=await sign(repo)
  const first=await commit(repo)
  await api(finish,{body:stale,status:409})
  await api(repo.url+'/commit/options',{body:stale,status:409})
  await commit(repo,'demo.go','package demo\n')
  const {proof,payload,verified}=await api(repo.url+'/proof/'+first)
  assert(verified)
  assert.equal(proof.accountId,alice.id)
  const {timestamp}=db.prepare('SELECT timestamp FROM signed_commits WHERE sha=?').get(first)
  assert.deepEqual(JSON.parse(payload),['goported.com/git/commit',repo.id,repo.name,null,first,
    'go.mod','Add go.mod',timestamp])
  const {commits,content}=await api(repo.url+'?path=demo.go')
  assert.equal(content,'package demo\n')
  assert.equal(commits.length,2)
  assert(commits.every(c=>c.signed && c.handle===alice.handle))
  await api(repo.url+'/proof/'+first,{user:bob,status:404})
  db.prepare('UPDATE signed_commits SET message=? WHERE sha=?').run('Changed',first)
  assert.equal((await api(repo.url+'/proof/'+first)).verified,false)
})

test('submission checks source, module declaration, receipt, stale SHA and duplicate pending requests',async t=>{
  const {db,create,commit,submit}=fixture(t)
  const repo=await create()
  await submit(repo,409)
  const initial=await commit(repo)
  await submit(repo,422)
  await commit(repo,'demo_test.go','package demo\n')
  await submit(repo,422)
  await commit(repo,'demo.go','package demo\n')
  for (const content of ['module example.org/wrong\n','module goported.com/demo-kit\nmodule another\n']) {
    await commit(repo,'go.mod',content)
    await submit(repo,422)
  }
  await commit(repo)
  await submit(repo,409,initial)
  const proof=db.prepare('SELECT proof FROM signed_commits WHERE sha=?').get(repo.sha).proof
  const change=db.prepare('UPDATE signed_commits SET proof=? WHERE sha=?')
  change.run('{}',repo.sha)
  await submit(repo,409)
  change.run(proof,repo.sha)
  const {verification}=await submit(repo)
  assert.equal(verification.status,'pending')
  assert.equal(verification.sha,repo.sha)
  await submit(repo,409)
  await commit(repo,'doc.go','package demo\n')
  await submit(repo,409)
  assert.equal(db.prepare('SELECT count(*) n FROM package_requests').get().n,1)
})

test('only an independent reviewer can verify the submitted revision after the owner edits main',async t=>{
  const {api,db,review,create,commit,submit}=fixture(t)
  const repo=await create()
  await commit(repo)
  const sha=await commit(repo,'demo.go','package demo\n')
  await submit(repo)
  await commit(repo,'demo.go','package demo\n// changed after submission\n')
  await api('review',{status:401})
  await review('',undefined,403,{id:'reader',scopes:['submissions:read']})
  const {requests}=await review()
  assert.equal(requests.length,1)
  const path='/'+requests[0].id
  const snapshot=await review(path+'?path=demo.go')
  assert.equal(snapshot.sha,sha)
  assert.equal(snapshot.content,'package demo\n')
  assert.equal(snapshot.verified,true)
  const body={sha,status:'verified'}
  for (const id of [alice.id,alice.handle,'@Alice']) await review(path,body,403,{...maintainer,id})
  await review(path,{...body,sha:repo.sha},409)
  await review(path,{...body,status:'changes'},400)
  const update=db.prepare('UPDATE signed_commits SET message=? WHERE sha=?')
  update.run('Changed',sha)
  await review(path,body,409)
  update.run('Add demo.go',sha)
  assert.equal((await review(path,body)).status,'verified')
  await review(path,body,404)
  assert.deepEqual((await review()).requests,[])
  const current=(await api(repo.url)).repo
  assert.equal(current.verification.sha,sha)
  assert.notEqual(current.sha,sha)
  const second=await create(bob)
  await commit(second)
  const next=await commit(second,'demo.go','package demo\n')
  await submit(second)
  const other='/'+(await review()).requests[0].id
  await review(other,{sha:next,status:'verified'},409)
  await review(other,{sha:next,status:'changes',feedback:'Choose another module name.'})
  assert.equal((await api(second.url,{user:bob})).repo.verification.status,'changes')
  await submit(second,409)
})

test('an unpushed intent never appears in history and does not block a later signed change',async t=>{
  const {api,git,create,sign,commit}=fixture(t)
  const repo=await create()
  const body=await sign(repo)
  const push=git.pushCommit
  git.pushCommit=()=>reject(409)
  await api(repo.url+'/commit/finish',{body,status:409})
  const empty=await api(repo.url)
  assert.equal(empty.repo.sha,null)
  assert.deepEqual(empty.commits,[])
  await api(repo.url+'/proof/'+body.sha,{status:404})
  git.pushCommit=push
  const sha=await commit(repo,'README.md','Hello')
  assert.deepEqual((await api(repo.url)).commits.map(c=>c.sha),[sha])
})

test('a signed push recovers after a transaction failure and an unknown remote tip is never adopted',async t=>{
  const {api,db,create,sign,remotes}=fixture(t)
  const repo=await create()
  const body=await sign(repo)
  // Abort the second operation in the D1 batch after Git has accepted the push.
  db.exec("CREATE TRIGGER fail_finalize BEFORE UPDATE ON signed_commits BEGIN SELECT RAISE(ABORT,'fixture'); END;")
  t.mock.method(console,'error',()=>{})
  await api(repo.url+'/commit/finish',{body,status:503})
  assert.equal(db.prepare('SELECT sha FROM personal_repos').get().sha,null)
  assert.equal(db.prepare('SELECT pushed FROM signed_commits').get().pushed,0)
  const remote=[...remotes.values()][0]
  assert.equal(remote.head,body.sha)
  db.exec('DROP TRIGGER fail_finalize')
  remote.head='f'.repeat(40)
  await api(repo.url,{status:409})
  remote.head=body.sha
  const result=await api(repo.url)
  assert.equal(result.repo.sha,body.sha)
  assert.equal(result.commits.length,1)
  assert.equal(db.prepare('SELECT pushed FROM signed_commits').get().pushed,1)
  assert.equal((await api(repo.url+'/proof/'+body.sha)).verified,true)
})
