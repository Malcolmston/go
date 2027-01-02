// Passwordless contributor identities. No client field grants an API role.
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server'
import {decodeClientDataJSON, isoBase64URL as b64} from '@simplewebauthn/server/helpers'

const rpID='git.goported.com'
const verification={expectedOrigin:'https://'+rpID,expectedRPID:rpID,requireUserVerification:true}
const cookie='__Host-gp_git'
const lifetime=7*24*60*60
const timeout=180000
const utf8=new TextEncoder()
const reserved=new Set(['admin','administrator','root','support','staff','moderator','moderators','security','system','operator','bot','official','verified','reviewer','owner','maintainer','malcolm-maintainer','api','git','goported','portci','gopher','accounts','account','login','logout','register','signup'])
const stmt=(env,q,...values)=>env.DB.prepare(q).bind(...values)
const random=()=>b64.fromBuffer(crypto.getRandomValues(new Uint8Array(32)))
const digest=async value=>b64.fromBuffer(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(value))))
const identity=({id,handle})=>({id,handle})
function check(ok,status,message) {
  if (!ok) throw Object.assign(new Error(message),{status})
}

function handleOf(value) {
  const handle=typeof value==='string'?value.trim().toLowerCase():''
  check(/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(handle),400,
    'Use 3–30 letters, numbers or hyphens. Start with a letter and end with a letter or number.')
  check(!reserved.has(handle) && !handle.startsWith('goported-'),409,'Choose a different handle.')
  return handle
}

function result(data,token) {
  const headers={'cache-control':'no-store','x-content-type-options':'nosniff'}
  if (token!==undefined) {
    headers['set-cookie']=cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(token?lifetime:0)
  }
  return Response.json(data,{headers})
}
async function sessionKey(request) {
  const values=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookie+'='))
  if (values.length!==1) return null
  const token=values[0].slice(cookie.length+1)
  return /^[\w-]{43}$/.test(token)?digest(token):null
}
export async function account(request,env) {
  const key=await sessionKey(request)
  if (!key) return null
  return await stmt(env,'SELECT a.id,a.handle FROM git_sessions s JOIN git_accounts a ON a.id=s.account_id WHERE s.digest=? AND s.expires>?',
    key,Date.now()).first() || null
}
async function startSession(request,env,user) {
  const token=random()
  const old=await sessionKey(request)
  const ops=[stmt(env,'INSERT INTO git_sessions(digest,account_id,expires) VALUES(?,?,?)',
    await digest(token),user.id,Date.now()+1000*lifetime)]
  if (old) ops.push(stmt(env,'DELETE FROM git_sessions WHERE digest=?',old))
  await env.DB.batch(ops)
  return result({user:identity(user)},token)
}

async function issue(env,purpose,options,user,nonce=null) {
  const now=Date.now()
  const challengeId=crypto.randomUUID()
  await env.DB.batch([
    stmt(env,'DELETE FROM git_challenges WHERE id IN (SELECT id FROM git_challenges WHERE expires<=? LIMIT 64)',now),
    stmt(env,'DELETE FROM git_sessions WHERE digest IN (SELECT digest FROM git_sessions WHERE expires<=? LIMIT 64)',now),
    stmt(env,'INSERT INTO git_challenges(id,purpose,challenge,account_id,handle,nonce,expires) VALUES(?,?,?,?,?,?,?)',
      challengeId,purpose,options.challenge,user?.id??null,user?.handle??null,nonce,now+timeout)
  ])
  return {challengeId,options}
}

async function consume(env,purpose,id) {
  check(typeof id==='string' && /^[0-9a-f-]{36}$/.test(id),400,'Invalid passkey request.')
  // DELETE RETURNING is the single-use boundary, even across concurrent Workers.
  const challenge=await stmt(env,'DELETE FROM git_challenges WHERE id=? AND purpose=? AND expires>? RETURNING *',
    id,purpose,Date.now()).first()
  check(challenge,400,'This passkey request expired or was already used. Please try again.')
  return challenge
}

const denied='Passkey verification failed. Please try again.'
function credentialId(credential) {
  const id=credential?.id
  check(typeof id==='string' && /^[\w-]{1,1364}$/.test(id) && id===credential.rawId,400,'Invalid passkey.')
  return id
}
async function verified(credential,operation) {
  try {
    const client=decodeClientDataJSON(credential.response.clientDataJSON)
    if (client.crossOrigin || client.topOrigin) throw Error()
    const response=await operation()
    if (response.verified) return response
  } catch {
    // Do not reflect client-supplied fields or library diagnostics.
  }
  check(false,401,denied)
}
async function finishRegistration(env,{challengeId,credential}) {
  const challenge=await consume(env,'register',challengeId)
  const id=credentialId(credential)
  const {registrationInfo}=await verified(credential,()=>verifyRegistrationResponse({
    ...verification,response:credential,expectedChallenge:challenge.challenge
  }))
  const key=registrationInfo?.credential
  check(key?.id===id && registrationInfo.userVerified,401,denied)
  const row=await stmt(env,
    'INSERT INTO git_accounts(id,handle,credential_id,public_key,counter,created) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id,handle',
    challenge.account_id,challenge.handle,key.id,b64.fromBuffer(key.publicKey),key.counter,Date.now()).first()
  check(row,409,'That handle or passkey is already registered.')
  return row
}
async function assertCredential(env,challenge,credential) {
  const id=credentialId(credential)
  const user=await stmt(env,'SELECT id,handle,public_key,counter FROM git_accounts WHERE credential_id=?',id).first()
  check(user && (!challenge.account_id || challenge.account_id===user.id) &&
    (!challenge.handle || challenge.handle===user.handle),401,denied)
  const returned=credential.response?.userHandle
  // Discoverable sign-in must identify the account. With allowCredentials,
  // authenticators can omit the handle when signing a commit.
  if (challenge.purpose==='login' || returned!=null) {
    check(returned===b64.fromBuffer(utf8.encode(user.id)),401,denied)
  }
  const {authenticationInfo}=await verified(credential,()=>verifyAuthenticationResponse({
    ...verification,response:credential,expectedChallenge:challenge.challenge,
    credential:{id,publicKey:b64.toBuffer(user.public_key),counter:user.counter}
  }))
  if (authenticationInfo.newCounter) {
    const saved=await stmt(env,'UPDATE git_accounts SET counter=? WHERE id=? AND counter=? RETURNING id',
      authenticationInfo.newCounter,user.id,user.counter).first()
    check(saved,409,'Passkey was used concurrently. Please try again.')
  }
  return user
}

export async function authAction(request,env,action,data={}) {
  check(request.method==='POST' && request.headers.get('origin')===verification.expectedOrigin,403,'Use the GoPorted Git site.')
  if (action==='logout') {
    const key=await sessionKey(request)
    if (key) await stmt(env,'DELETE FROM git_sessions WHERE digest=?',key).run()
    return result({user:null},'')
  }
  if (action==='register/options') {
    const user={id:crypto.randomUUID(),handle:handleOf(data.handle)}
    check(!await stmt(env,'SELECT 1 FROM git_accounts WHERE handle=?',user.handle).first(),409,'That handle is already registered.')
    const options=await generateRegistrationOptions({
      rpID,rpName:'GoPorted Git',userID:utf8.encode(user.id),userName:user.handle,
      timeout,attestationType:'none',
      authenticatorSelection:{residentKey:'required',userVerification:'required'}
    })
    return result(await issue(env,'register',options,user))
  }
  if (action==='register/finish') return startSession(request,env,await finishRegistration(env,data))
  if (action==='login/options') {
    const options=await generateAuthenticationOptions({rpID,timeout,userVerification:'required'})
    return result(await issue(env,'login',options,data.handle?{handle:handleOf(data.handle)}:null))
  }
  if (action==='login/finish') {
    const challenge=await consume(env,'login',data.challengeId)
    return startSession(request,env,await assertCredential(env,challenge,data.credential))
  }
  check(false,404,'Unknown account action.')
}

// Bind the signature to the server's exact immutable commit payload. The nonce
// prevents repeated requests for the same bytes producing the same challenge.
async function signingData(user,payload,nonce) {
  check(typeof payload==='string' && payload.length,400,'Missing commit content.')
  const payloadDigest=await digest(payload)
  const challenge=await digest(JSON.stringify(['goported.com/git/commit/v1',user.id,user.handle,nonce,payloadDigest]))
  return {payloadDigest,challenge}
}
export async function beginSignature(env,user,payload) {
  check(user?.id,401,'Sign in to sign this commit.')
  const account=await stmt(env,'SELECT credential_id FROM git_accounts WHERE id=? AND handle=?',user.id,user.handle).first()
  check(account,401,'Account unavailable.')
  const nonce=random()
  const {challenge}=await signingData(user,payload,nonce)
  const options=await generateAuthenticationOptions({
    rpID,timeout,userVerification:'required',challenge:b64.toBuffer(challenge),
    allowCredentials:[{id:account.credential_id}]
  })
  return issue(env,'sign',options,user,nonce)
}
export async function verifySignature(env,user,payload,challengeId,credential) {
  check(user?.id,401,'Sign in to sign this commit.')
  const issued=await consume(env,'sign',challengeId)
  check(user.id===issued.account_id && user.handle===issued.handle,403,'This signing request belongs to another account.')
  const {payloadDigest,challenge}=await signingData(user,payload,issued.nonce)
  check(issued.challenge===challenge,409,'Commit content changed. Review and sign the new version.')
  const signer=await assertCredential(env,issued,credential)
  const {clientDataJSON,authenticatorData,signature}=credential.response
  return {
    type:'webauthn',version:1,accountId:signer.id,handle:signer.handle,
    nonce:issued.nonce,payloadDigest,publicKey:signer.public_key,clientDataJSON,authenticatorData,signature
  }
}

// Offline receipt verification requires the account's independently pinned
// identity, including its COSE public key. The sign-in credential ID is not
// signed by WebAuthn and is deliberately excluded from published receipts.
export async function verifyProof(proof,payload,identity) {
  if (proof?.type!=='webauthn' || proof.version!==1 || !identity?.id ||
      identity.id!==proof.accountId || identity.handle!==proof.handle || identity.publicKey!==proof.publicKey) return false
  try {
    const {payloadDigest,challenge}=await signingData(identity,payload,proof.nonce)
    if (payloadDigest!==proof.payloadDigest) return false
    const {clientDataJSON,authenticatorData,signature}=proof
    const id='cHJvb2Y'
    const response={id,rawId:id,type:'public-key',response:{clientDataJSON,authenticatorData,signature}}
    await verified(response,()=>verifyAuthenticationResponse({
      ...verification,response,expectedChallenge:challenge,
      credential:{id,publicKey:b64.toBuffer(identity.publicKey),counter:0}
    }))
    return true
  } catch {
    return false
  }
}
