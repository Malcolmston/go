const FORK_ORIGIN='https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'
const MAX_FORKS=5
const result=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
const reject=(status,message)=>{throw Object.assign(new Error(message),{status})}
const canFork=actor=>actor?.scopes.some(s=>s==='submissions:write'||s==='submissions:publish')
async function forkName(owner,repo){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([owner,repo])))
 return 'fork-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('').slice(0,40)
}
export async function social(request,env,name,auth,readBody){
 const sql=(q,...args)=>env.DB.prepare(q).bind(...args)
 const owner=request.headers.has('authorization')||request.method!=='GET'?await auth(request):null
 if(owner&&(typeof owner.id!=='string'||!owner.id||owner.id.length>256||!Array.isArray(owner.scopes)))reject(401,'Invalid account.')
 const state=async()=>{
  const row=await sql('SELECT (SELECT COUNT(*) FROM stars WHERE repo=?) stars, (SELECT COUNT(*) FROM forks WHERE repo=? AND state=\'ready\') forks',name,name).first()
  const publicState={stars:row.stars,forks:row.forks}
  if(!owner)return publicState
  const star=await sql('SELECT 1 AS starred FROM stars WHERE repo=? AND owner=?',name,owner.id).first()
  const fork=await sql('SELECT name,state,remote FROM forks WHERE repo=? AND owner=?',name,owner.id).first()
  return {...publicState,account:owner.id,starred:!!star,canFork:canFork(owner),fork:fork?{state:fork.state,...(fork.state==='ready'?{remote:fork.remote}:{})}:null}
 }
 if(request.method==='GET')return result(await state())
 if(request.method!=='POST')reject(405,'Unsupported method.')
 if(!owner)reject(401,'Connect your GoPorted account.')
 const data=await readBody(request)
 if(data.action==='star'||data.action==='unstar'){
  if(data.action==='star')await sql('INSERT OR IGNORE INTO stars(repo,owner,created) VALUES(?,?,?) RETURNING owner',name,owner.id,Date.now()).first()
  else await sql('DELETE FROM stars WHERE repo=? AND owner=? RETURNING owner',name,owner.id).first()
  return result(await state())
 }
 if(!canFork(owner))reject(403,'Forks require a GoPorted contributor credential.')
 if(data.action==='fork'){
  const existing=await sql('SELECT state FROM forks WHERE repo=? AND owner=?',name,owner.id).first()
  if(existing)return result(await state())
  const fork=await forkName(owner.id,name)
  // One independent, private fork per source/account; reserve before incurring storage costs.
  const reserved=await sql('INSERT OR IGNORE INTO forks(repo,owner,name,state,created) SELECT ?,?,?,\'creating\',? WHERE (SELECT COUNT(*) FROM forks WHERE owner=?)<? RETURNING name',name,owner.id,fork,Date.now(),owner.id,MAX_FORKS).first()
  if(!reserved){
   if(await sql('SELECT state FROM forks WHERE repo=? AND owner=?',name,owner.id).first())return result(await state())
   reject(409,'Your account has reached its five hosted forks limit.')
  }
  let source
  try{
   source=await env.HOSTED_GIT.get(name)
   const created=await source.fork(fork,{description:'Private GoPorted contributor fork',defaultBranchOnly:true,readOnly:false})
   if(![FORK_ORIGIN+fork,FORK_ORIGIN+fork+'.git'].includes(created?.remote))throw Error('Unexpected fork remote')
   await sql('UPDATE forks SET state=\'ready\',remote=? WHERE repo=? AND owner=? AND name=? AND state=\'creating\' RETURNING name',created.remote,name,owner.id,fork).first()
  }catch{
   // A timeout may mean the fork was actually created. Preserve the reservation
   // rather than issuing duplicate creation requests or deleting unknown resources.
   reject(503,'Fork creation could not be confirmed. Contact a maintainer to reconcile your reserved fork.')
  }finally{try{source?.[Symbol.dispose]?.()}catch{}}
  return result(await state(),201)
 }
 if(data.action==='fork-token'){
  const fork=await sql('SELECT name,state,remote FROM forks WHERE repo=? AND owner=?',name,owner.id).first()
  if(!fork||fork.state!=='ready'||fork.name!==await forkName(owner.id,name)||![FORK_ORIGIN+fork.name,FORK_ORIGIN+fork.name+'.git'].includes(fork.remote))reject(404,'Create your own hosted fork first.')
  let repo
  try{
   repo=await env.HOSTED_GIT.get(fork.name)
   const token=await repo.createToken('write',900)
   if(typeof token?.plaintext!=='string'||!token.plaintext)reject(503,'Could not issue fork credential.')
   return result({remote:fork.remote,token:token.plaintext,expiresAt:token.expiresAt})
  }finally{try{repo?.[Symbol.dispose]?.()}catch{}}
 }
 reject(400,'Unknown social action.')
}
