import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {branches,tip,compare,advance,assertForward,createBranch} from './git.mjs'

// Local tests use native Git to resolve every ref, read every object and handle
// each receive-pack exchange. Neither Cloudflare credentials nor a live remote
// are needed.
function setup(t) {
  const root=mkdtempSync(join(tmpdir(),'portci-ref-test-')), bare=join(root,'remote.git')
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const identity={...process.env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',
    GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'test@example.test',
    GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'test@example.test'}
  const run=(args,input)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{
    cwd:root,input,env:identity,stdio:['pipe','pipe','pipe']
  })
  const git=(...args)=>run(args).toString().trim()
  const obj=(...args)=>git('--git-dir='+bare,...args)
  git('init','--quiet','--object-format=sha1','-b','main')
  const write=(p,s)=>writeFileSync(join(root,p),s)
  const record=message=>{
    git('add','-A',':!remote.git');git('commit','--quiet','-m',message)
    return git('rev-parse','HEAD')
  }
  write('text','first\nchanging\nlast\n')
  write('gone','delete me\n')
  const base=record('base')
  git('switch','-qc','review/parent')
  write('text','first\nchanged\nlast\n')
  rmSync(join(root,'gone'))
  mkdirSync(join(root,'sub'));write('sub/new','added')
  const parent=record('parent')
  git('switch','-qc','review/child')
  write('bin',new Uint8Array([0,1,2]))
  const child=record('child')
  git('switch','-qc','other',base)
  write('side','side\n')
  const other=record('other')
  git('merge','-q','--no-ff','review/child','-m','merged')
  const merge=git('rev-parse','HEAD')
  git('switch','-q','main')
  git('clone','--quiet','--bare','.',bare)
  const calls={writes:0,tokens:0,revokes:0,gets:0,disposed:0}
  const env={HOSTED_GIT:{async get(name) {
    assert.equal(name,'uuid')
    calls.gets++
    return {
      [Symbol.dispose](){calls.disposed++},
      async listRefs({prefix,limit}) {
        const refs=obj('for-each-ref','--format=%(refname) %(objectname)','refs/heads').split('\n')
          .map(line=>{const [name,hash]=line.split(' ');return {name,hash}})
          .filter(e=>e.name.startsWith(prefix))
        return {refs:refs.slice(0,limit)}
      },
      async readCommit(hash) {
        if (!/^[a-f0-9]{40}$/.test(hash)) return null
        try {
          const [parents,message]=obj('show','-s','--format=%P@%s',hash).split('@')
          return {hash,parents:parents?parents.split(' '):[],message}
        } catch { return null }
      },
      async readTree({ref,path}) {
        const entries=obj('ls-tree','-l',ref+(path?':'+path:'')).split('\n').filter(Boolean).map(s=>{
          const [meta,name]=s.split('\t'),[mode,type,hash,size]=meta.split(/\s+/)
          return {mode,type,name,hash,size:Number(size)}
        })
        return {entries}
      },
      async readBlob(hash) {return new Blob([run(['--git-dir='+bare,'cat-file','blob',hash])])},
      async createToken(scope,ttl) {
        assert.equal(scope,'write');assert.equal(ttl,60);calls.tokens++
        return {id:'test-id',plaintext:'fixture-only'}
      },
      async revokeToken(id) {assert.equal(id,'test-id');calls.revokes++}
    }
  }}}
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    calls.writes++
    assert.equal(url,'https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/uuid.git/git-receive-pack')
    assert.equal(opts.method,'POST')
    assert.equal(opts.redirect,'manual')
    assert.equal(opts.headers.authorization,'Bearer fixture-only')
    if (calls.transportError) throw Error('fixture-only should not leak')
    if (calls.race) obj('update-ref','refs/heads/main',other,base)
    const bytes=run(['receive-pack','--stateless-rpc',bare],opts.body)
    return new Response(bytes)
  })
  return {env,base,parent,child,other,merge,calls,obj}
}

test('diff returns the exact changed files, textual hunks and binary fallback',async t=>{
  const {env,base,parent,child,other,merge,calls}=setup(t)
  const {files,commits,truncated}=await compare(env,'uuid',base,parent)
  assert.equal(truncated,false)
  assert.deepEqual(files.map(f=>[f.path,f.status,f.additions,f.deletions]),[
    ['gone','deleted',0,1],['sub/new','added',1,0],['text','modified',1,1]
  ])
  assert.deepEqual(commits,[{sha:parent,message:'parent'}])
  assert.match(files[2].patch,/@@ -1,3 \+1,3 @@\n first\n-changing\n\+changed\n last\n/)
  assert.match(files[1].patch,/No newline at end of file/)
  const diff=await compare(env,'uuid',base,child)
  assert.equal(diff.truncated,true)
  assert.equal(diff.files.find(f=>f.path==='bin').patch,null)
  assert.deepEqual(diff.commits.map(c=>c.sha),[parent,child])
  await assert.rejects(compare(env,'uuid',child,other),{status:409})
  assert.equal(await assertForward(env,'uuid',child,merge),true)
  assert.equal(calls.gets,calls.disposed)
})

test('native Git receives an atomic stack fast-forward and verifies the resulting tip',async t=>{
  const {env,base,parent,child,other,calls,obj}=setup(t)
  assert.deepEqual((await branches(env,'uuid'))[0],{name:'main',sha:base})
  assert.equal(await tip(env,'uuid','review/parent'),parent)
  assert.equal(await advance(env,'uuid',base,child),child)
  assert.equal(obj('rev-parse','refs/heads/main'),child)
  assert.equal(obj('rev-parse','refs/heads/review/parent'),parent)
  await assert.rejects(advance(env,'uuid',base,other),{status:409})
  await assert.rejects(advance(env,'uuid',child,parent),{status:409})
  await assert.rejects(advance(env,'uuid',child,child),{status:409})
  assert.equal(calls.writes,1)
  assert.equal(calls.revokes,1)
  assert.equal(calls.gets,calls.disposed)
})

test('a racing write between ref check and native receive-pack is never overwritten',async t=>{
  const {env,base,child,other,calls,obj}=setup(t)
  calls.race=true
  await assert.rejects(advance(env,'uuid',base,child),{status:409})
  assert.equal(obj('rev-parse','refs/heads/main'),other)
  assert.equal(calls.writes,1)
  assert.equal(calls.revokes,1)
})

test('branch creation is create-only under review/ and rejects unsafe targets',async t=>{
  const {env,base,child,calls,obj}=setup(t)
  assert.equal(await createBranch(env,'uuid','review/demo',base),base)
  assert.equal(obj('rev-parse','refs/heads/review/demo'),base)
  await assert.rejects(createBranch(env,'uuid','review/demo',child),{status:409})
  for (const branch of ['main','review/','review/main\n','review/../main','review/a.lock','review/@{0}','review/foo//bar','review/\0main']) {
    await assert.rejects(createBranch(env,'uuid',branch,child),{status:400})
  }
  await assert.rejects(createBranch(env,'missing','review/demo',child),{status:404})
  await assert.rejects(createBranch(env,'uuid','review/missing','f'.repeat(40)),{status:409})
  await assert.rejects(advance(env,'uuid',base,'0'.repeat(40)),{status:400})
  await assert.rejects(tip(env,'uuid','review/par'),{status:404})
  assert.equal(calls.writes,1)
  assert.equal(calls.revokes,1)
})

test('transport failures never log credentials or skip scoped token cleanup',async t=>{
  const {env,base,child,calls}=setup(t)
  calls.transportError=true
  await assert.rejects(advance(env,'uuid',base,child),{status:502,message:'Hosted Git temporarily unavailable'})
  assert.equal(await tip(env,'uuid','main'),base)
  assert.equal(calls.tokens,calls.revokes)
  assert.equal(calls.gets,calls.disposed)
})
