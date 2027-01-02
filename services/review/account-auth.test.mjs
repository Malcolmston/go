import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {isoCBOR} from '@simplewebauthn/server/helpers'
import {account,authAction,beginSignature,verifyProof,verifySignature} from './account-auth.mjs'

const origin='https://git.goported.com'
const b64=v=>Buffer.from(v).toString('base64url')
const hash=v=>createHash('sha256').update(v).digest()
const request=(cookie='',site=origin)=>new Request(origin+'/',{method:'POST',headers:{cookie,origin:site}})
const session=response=>response.headers.get('set-cookie').split(';')[0]

// Exercise the production SQL against isolated, transactional SQLite.
function fixture(t) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(readFileSync(new URL('account-auth.sql',import.meta.url),'utf8'))
  const DB={
    prepare(query) {
      const st=db.prepare(query)
      return {bind:(...args)=>({
        first:()=>st.get(...args),all:()=>st.all(...args),run:()=>st.run(...args)
      })}
    },
    async batch(ops) {
      db.exec('BEGIN')
      try {
        const result=ops.map(op=>op.all())
        db.exec('COMMIT')
        return result
      } catch(e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
  }
  const env={DB}
  const action=(name,data,req=request())=>authAction(req,env,name,data)
  const options=async (name,data)=>(await action(name+'/options',data)).json()
  return {db,env,action,options}
}

// One software test authenticator. Generate fresh ES256 keys for each test,
// perform a "none" registration and sign real assertions end to end.
function authenticator() {
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const {x,y}=publicKey.export({format:'jwk'})
  const coord=v=>new Uint8Array(Buffer.from(v,'base64url'))
  const cose=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,coord(x)],[-3,coord(y)]]))
  const raw=randomBytes(32),id=b64(raw)
  const rp=hash('git.goported.com')
  const credential={id,rawId:id,type:'public-key',clientExtensionResults:{}}
  const client=(type,challenge,extra)=>Buffer.from(JSON.stringify({type,challenge,origin,crossOrigin:false,...extra}))
  let userHandle
  function create({challengeId,options},{flags=0x45}={}) {
    userHandle=options.user.id
    const authData=Buffer.concat([rp,Buffer.of(flags),Buffer.alloc(4+16),Buffer.of(0,32),raw,cose])
    const attestationObject=isoCBOR.encode(new Map([
      ['fmt','none'],['attStmt',new Map()],['authData',new Uint8Array(authData)]
    ]))
    const response={clientDataJSON:b64(client('webauthn.create',options.challenge)),
      attestationObject:b64(attestationObject),transports:['internal']}
    return {challengeId,credential:{...credential,response}}
  }
  function get({challengeId,options},{flags=5,counter=0,extra,handle=userHandle}={}) {
    const clientBytes=client('webauthn.get',options.challenge,extra)
    const count=Buffer.alloc(4)
    count.writeUInt32BE(counter)
    const authData=Buffer.concat([rp,Buffer.of(flags),count])
    const signature=sign('sha256',Buffer.concat([authData,hash(clientBytes)]),privateKey)
    const response={clientDataJSON:b64(clientBytes),authenticatorData:b64(authData),signature:b64(signature),userHandle:handle}
    return {challengeId,credential:{...credential,response}}
  }
  return {create,get,id}
}

async function register(f,key,handle='alice') {
  const data=key.create(await f.options('register',{handle}))
  const response=await f.action('register/finish',data)
  return {user:(await response.json()).user,cookie:session(response)}
}

test('register, rotate a hashed session, log out, sign back in, expire',async t=>{
  const f=fixture(t),key=authenticator()
  const start=await f.options('register',{handle:' Alice-2 '})
  assert.equal(start.options.rp.id,'git.goported.com')
  assert.equal(start.options.authenticatorSelection.residentKey,'required')
  assert.equal(start.options.authenticatorSelection.userVerification,'required')
  const data=key.create(start)
  const registered=await f.action('register/finish',data)
  const {user}=await registered.json()
  assert.deepEqual(user,{id:Buffer.from(start.options.user.id,'base64url').toString(),handle:'alice-2'})
  assert.match(registered.headers.get('set-cookie'),/^__Host-gp_git=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800$/)
  assert.equal(registered.headers.get('cache-control'),'no-store')
  const cookie=session(registered),req=request(cookie)
  assert.equal(f.db.prepare('SELECT digest FROM git_sessions').get().digest,b64(hash(cookie.split('=')[1])))
  assert.deepEqual({...await account(req,f.env)},user)
  assert.equal(await account(request(),f.env),null)
  await assert.rejects(f.action('register/finish',data),{status:400})
  await assert.rejects(f.options('register',{handle:'ALICE-2'}),{status:409})
  const login=await f.options('login')
  assert.equal(login.options.userVerification,'required')
  const assertion=key.get(login)
  const fresh=await f.action('login/finish',assertion,req)
  await assert.rejects(f.action('login/finish',assertion),{status:400})
  assert.equal(await account(req,f.env),null)
  assert.deepEqual(await fresh.json(),{user})
  const current=request(session(fresh))
  assert.deepEqual({...await account(current,f.env)},user)
  const logout=await f.action('logout',{},current)
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/)
  assert.equal(await account(current,f.env),null)
  const again=await f.action('login/finish',key.get(await f.options('login')))
  f.db.exec('UPDATE git_sessions SET expires=0')
  assert.equal(await account(request(session(again)),f.env),null)
})

test('enforce handle, origin, expiry, user verification, identity and counters',async t=>{
  const f=fixture(t),key=authenticator()
  await assert.rejects(f.action('login/options',{},request('','https://example.com')),{status:403})
  for (const handle of ['1abc','a-','a.b','abc-','x'.repeat(31)]) {
    await assert.rejects(f.options('register',{handle}),{status:400})
  }
  await assert.rejects(f.options('register',{handle:'Admin'}),{status:409})
  const pending=await f.options('register',{handle:'alice'})
  await assert.rejects(f.action('register/finish',key.create(pending,{flags:0x41})),{status:401})
  await register(f,key)
  const expired=await f.options('login')
  f.db.exec('UPDATE git_challenges SET expires=0')
  await assert.rejects(f.action('login/finish',key.get(expired)),{status:400})
  for (const invalid of [{flags:1},{handle:null},{extra:{origin:'https://example.com'}},{extra:{crossOrigin:true}}]) {
    await assert.rejects(f.action('login/finish',key.get(await f.options('login'),invalid)),{status:401})
  }
  const counterLogin=async()=>f.action('login/finish',key.get(await f.options('login'),{counter:3}))
  await counterLogin()
  await assert.rejects(counterLogin(),{status:401})
})

test('sign an exact commit and verify its receipt against the account public key',async t=>{
  const f=fixture(t),key=authenticator()
  const {user}=await register(f,key)
  const payload=JSON.stringify({repo:'alice/go',parent:null,message:'first',path:'hello.go',contents:'package hello\n'})
  const start=await beginSignature(f.env,user,payload)
  assert.equal(start.options.allowCredentials[0].id,key.id)
  const {challengeId,credential}=key.get(start,{handle:null})
  const proof=await verifySignature(f.env,user,payload,challengeId,credential)
  assert.equal(JSON.stringify(proof).includes(key.id),false)
  const pinned=f.db.prepare('SELECT id,handle,public_key AS publicKey FROM git_accounts').get()
  assert.equal(await verifyProof(proof,payload,pinned),true)
  assert.equal(await verifyProof(proof,payload+' ',pinned),false)
  assert.equal(await verifyProof(proof,payload,{...pinned,publicKey:'other'}),false)
  assert.equal(await verifyProof({...proof,nonce:'other'},payload,pinned),false)
  await assert.rejects(verifySignature(f.env,user,payload,challengeId,credential),{status:400})
  const next=await beginSignature(f.env,user,payload)
  assert.notEqual(next.options.challenge,start.options.challenge)
  await assert.rejects(verifySignature(f.env,user,payload+' ',next.challengeId,key.get(next).credential),{status:409})
  const last=await beginSignature(f.env,user,payload)
  const {user:bob}=await register(f,authenticator(),'bob')
  await assert.rejects(verifySignature(f.env,bob,payload,last.challengeId,key.get(last).credential),{status:403})
})
