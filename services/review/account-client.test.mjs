import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { accountPage } from './account-page.mjs'

const client = readFileSync(new URL('./account-client.js',import.meta.url),'utf8')
let JSDOM
try { ({JSDOM} = createRequire(import.meta.url)('jsdom')) }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e }

test('personal repositories use a self-hosted account page and text-only file rendering', () => {
  const page = accountPage()
  assert.match(page,/<script src="\/review\/account.js" defer><\/script>/)
  assert.match(page,/<link rel="stylesheet" href="\/review\/account.css">/)
  assert.doesNotMatch(client,/innerHTML|insertAdjacentHTML|document\.cookie|localStorage|sessionStorage/)
})

const idle = () => new Promise(resolve => setImmediate(resolve))
const user = {id:'u',handle:'alex'}
const repo = {id:'abc',name:'tiny-go',description:'<img src=x>',sha:null,updated:123,verification:null}
const step = {challengeId:'c',options:{challenge:'AQI',user:{id:'AwQ'}}}
const sha = 'a'.repeat(40)
async function setup(t,query,handle) {
  const dom = new JSDOM(accountPage(),{url:'https://git.goported.com/review/account'+query,runScripts:'outside-only'})
  t.after(() => dom.window.close())
  const {window} = dom
  const calls = []
  window.fetch = async (url,init) => {
    const path = url.replace(/^\/review\/account\/api\//,'')
    const body = init.body && JSON.parse(init.body)
    calls.push({path,body,init})
    const result = handle(path,body)
    if (!result) throw new Error('Unexpected call '+path)
    return {ok:!result.error,status:result.error ? 400 : 200,json:async () => JSON.parse(JSON.stringify(result))}
  }
  window.PublicKeyCredential = {
    parseCreationOptionsFromJSON: options => options,
    parseRequestOptionsFromJSON: options => options
  }
  const credential = {toJSON:() => ({id:'id',type:'public-key'})}
  const credentials = {create:async () => credential,get:async () => credential}
  Object.defineProperty(window.navigator,'credentials',{value:credentials})
  window.eval(client)
  await idle()
  const get = selector => window.document.querySelector(selector)
  const click = async label => {
    const button = [...window.document.querySelectorAll('button')].find(el => el.textContent === label)
    assert.ok(button,'Button '+label+' missing. '+get('#workspace').textContent)
    assert.equal(button.disabled,false)
    button.click()
    await idle()
  }
  return {window,credentials,get,click,calls}
}

test('signup normalizes handle and repository name, then opens the empty repository', {skip:!JSDOM}, async t => {
  let signedIn = false
  const {get,click,calls,window} = await setup(t,'?mode=signup',path => {
    if (path.startsWith('me')) return {user:signedIn ? user : null,repos:[]}
    if (path === 'register/options') return step
    if (path === 'register/finish') { signedIn=true; return {user} }
    if (path === 'repos') return {repo}
    if (path === 'repos/abc') return {repo,files:[],commits:[]}
  })
  get('[name=handle]').value = 'Alex'
  await click('Create account with passkey')
  assert.deepEqual(calls[1].body,{handle:'alex'})
  assert.deepEqual(calls[2].body,{challengeId:'c',credential:{id:'id',type:'public-key'}})
  assert.ok(get('#profile').textContent.includes('@alex'))
  await click('New repository')
  get('[name=name]').value = 'Tiny-Go'
  await click('Create repository')
  assert.equal(calls[4].body.name,'tiny-go')
  assert.equal(window.location.search,'?repo=abc')
  assert.match(get('#workspace').textContent,/Make your first commit/)
  assert.equal(get('#workspace img'),null)
  assert.equal(get('[name=summary]'),null)
  await click('go.mod')
  assert.match(get('[name=content]').value,/^module goported\.com\/tiny-go\n/)
  for (const call of calls) {
    assert.equal(call.init.credentials,'same-origin')
    assert.equal(call.init.cache,'no-store')
    assert.equal(call.init.referrerPolicy,'origin')
    if (call.body) {
      assert.equal(call.init.method,'POST')
      assert.equal(call.init.headers['Content-Type'],'application/json')
    }
  }
})

test('discoverable login serializes older WebAuthn credentials without a handle field', {skip:!JSDOM}, async t => {
  let signedIn = false
  const {get,window,credentials,click,calls} = await setup(t,'?mode=signin',path => {
    if (path === 'me') return {user:signedIn ? user : null,repos:[]}
    if (path === 'login/options') return step
    if (path === 'login/finish') { signedIn = true; return {user} }
  })
  window.PublicKeyCredential = {}
  const rawId = Uint8Array.of(251,255).buffer
  let challenge
  credentials.get = async params => {
    challenge = [...params.publicKey.challenge]
    return {id:'-_8',type:'public-key',rawId,getClientExtensionResults:() => ({}),
      response:{clientDataJSON:rawId,userHandle:rawId,signature:rawId,authenticatorData:rawId}}
  }
  assert.equal(get('[name=handle]'),null)
  await click('Sign in with passkey')
  assert.deepEqual(challenge,[1,2])
  assert.deepEqual(calls[1].body,{})
  assert.equal(calls[2].body.credential.response.userHandle,'-_8')
  assert.equal(calls[2].body.credential.rawId,'-_8')
  assert.equal(get('h1').textContent,'Your repositories')
})

test('a cancelled signing keeps the draft, then submission pins review and proof to the signed commit', {skip:!JSDOM}, async t => {
  let committed = false
  const {get,click,calls,credentials} = await setup(t,'?repo=abc',path => {
    if (path.startsWith('me')) return {user,repos:[]}
    if (path === 'repos/abc') return committed
      ? {repo:{...repo,sha},files:['go.mod','package.go'],commits:[{sha,message:'Add package.go',path:'package.go',handle:'alex',created:123,signed:true}]}
      : {repo,files:['go.mod'],commits:[]}
    if (path.endsWith('/commit/options')) return {...step,timestamp:123,sha}
    if (path.endsWith('/commit/finish')) { committed=true; return {sha} }
    if (path.endsWith('/verify')) return {verification:{sha,status:'pending',created:123}}
  })
  await click('package.go')
  const original = credentials.get
  credentials.get = async () => { throw Object.assign(new Error('cancelled'),{name:'NotAllowedError'}) }
  await click('Sign and commit')
  assert.match(get('[role=alert]').textContent,/cancelled/)
  assert.equal(committed,false)
  assert.equal(get('[name=content]').value,'package tiny_go\n')
  credentials.get = original
  await click('Sign and commit')
  const finish = calls.find(c => c.path.endsWith('/finish'))
  assert.deepEqual(finish.body,{base:null,path:'package.go',content:'package tiny_go\n',message:'Add package.go',
    credential:{id:'id',type:'public-key'},timestamp:123,challengeId:'c'})
  assert.equal(get('.proof').pathname,'/review/account/api/repos/abc/proof/'+sha)
  const summary = 'Test this package using go test ./...'
  get('[name=summary]').value = summary
  await click('Request verification')
  assert.deepEqual(calls.at(-1).body,{sha,summary})
  assert.equal(get('.commit .badge').textContent,'In review')
  assert.equal(get('[name=summary]'),null)
})

test('older verification is scoped to its own commit, and source and feedback stay plain text', {skip:!JSDOM}, async t => {
  const content = 'package demo\n// <img src=x>\n'
  const verification = {sha:'b'.repeat(40),status:'verified',feedback:'<img src=x>',created:123}
  const {get,click,calls} = await setup(t,'?repo=abc',path => {
    if (path.startsWith('me')) return {user,repos:[]}
    if (path.startsWith('repos/abc')) return {repo:{...repo,sha,verification},files:['go.mod','src/demo.go'],content,commits:[]}
  })
  assert.match(get('#workspace').textContent,/Verified · older revision/)
  assert.ok(get('[name=summary]'))
  await click('src/demo.go')
  assert.equal(calls.at(-1).path,'repos/abc?path=src%2Fdemo.go')
  assert.equal(get('.source').textContent,content)
  assert.equal(get('.keyword').textContent,'package')
  assert.equal(get('#workspace img'),null)
  await click('Edit')
  assert.equal(get('[name=path]').readOnly,true)
  assert.equal(get('[name=content]').value,content)
  get('[name=content]').value = 'π'.repeat(16385)
  await click('Sign and commit')
  assert.match(get('[role=alert]').textContent,/32 KiB/)
  assert.equal(calls.length,3)
})
