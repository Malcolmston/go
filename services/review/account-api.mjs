import names from '../git-edge/hosted-repos.json' with {type:'json'}
import {authenticate,readBody} from './api.mjs'
import * as accounts from './account-auth.mjs'
import * as hosted from './account-git.mjs'

const origin='https://git.goported.com'
const reserved=new Set([...names,'api','git','goported','www','admin','repository','review','account','ci','portci',
  'browse','repo','repos','mcp','login','signup','contribute','dashboard','security','developers','help','support','about',
  'libraries','parity','releases','explore','ask','ai','docs','search','assets','static','playground'])
const json=(data,status=200)=>Response.json(data,{status,headers:{
  'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'
}})
function check(ok,status,message) {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function field(value,min,max,label) {
  const text=typeof value==='string'?value.trim():''
  check(text.length>=min && text.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text),400,
    label+' must contain '+min+'–'+max+' characters.')
  return text
}
const storage=repo=>'personal-'+repo.id.replaceAll('-','')
const sql=(env,q,...args)=>env.DB.prepare(q).bind(...args)
const missing='Repository not found.'
const stale='The revision changed. Reload the repository before continuing.'
const selection='SELECT r.id,r.name,r.description,r.sha,r.updated,r.owner_id FROM personal_repos r WHERE ready=1 AND owner_id=?'

// Reconstruct the exact representation used for the signed challenge from the
// stored Git revision and its owner. Never accept a pre-built payload or author.
function payload(repo,commit) {
  return JSON.stringify(['goported.com/git/commit',repo.id,repo.name,commit.base,commit.sha,
    commit.path,commit.message,commit.timestamp])
}
async function receipt(env,auth,repo,sha) {
  const commit=await sql(env,'SELECT * FROM signed_commits WHERE repo_id=? AND sha=? AND pushed=1 AND actor_id=?',
    repo.id,sha,repo.owner_id).first()
  check(commit,404,'No signature recorded for that revision.')
  const identity=await sql(env,'SELECT id,handle,public_key AS publicKey FROM git_accounts WHERE id=?',repo.owner_id).first()
  const proof=JSON.parse(commit.proof)
  const signed=payload(repo,commit)
  return {sha,proof,payload:signed,verified:await auth.verifyProof(proof,signed,identity)}
}
async function view(env,repo) {
  const {id,name,description,sha,updated}=repo
  const verification=await sql(env,'SELECT sha,status,feedback,created FROM package_requests WHERE repo_id=? ORDER BY created DESC LIMIT 1',id).first()
  return {id,name,description,sha,updated,verification:verification??null}
}
async function create(env,git,user,data) {
  const name=field(data.name,2,48,'Repository name')
  const description=field(data.description??'',0,180,'Description')
  check(/^[a-z][a-z0-9-]*[a-z0-9]$/.test(name) && !/[\n\r]/.test(description),400,
    'Use lowercase letters, numbers and hyphens. Start with a letter and end with a letter or number.')
  check(!reserved.has(name) && !name.startsWith('goported-'),409,'That module name is reserved or already in the catalog.')
  const id=crypto.randomUUID(),now=Date.now()
  const repo=await sql(env,'INSERT OR IGNORE INTO personal_repos(id,name,description,owner_id,created,updated) '+
    'SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM personal_repos WHERE owner_id=?)<5 RETURNING *',
    id,name,description,user.id,now,now,user.id).first()
  check(repo,409,'That name is already in use in your account or you reached the five repository limit.')
  try {
    await git.createRepository(env,storage(repo))
  } catch(error) {
    // An uncertain upstream result must never cause an existing repo to be
    // assigned to somebody else. Every retry uses a fresh, unguessable ID.
    await sql(env,'DELETE FROM personal_repos WHERE id=? AND ready=0',id).run()
    throw error
  }
  await sql(env,'UPDATE personal_repos SET ready=1 WHERE id=?',id).run()
  return json({repo:await view(env,repo)},201)
}

async function finalize(env,repo,sha) {
  const [update]=await env.DB.batch([
    sql(env,'UPDATE personal_repos SET sha=?,updated=? WHERE id=? AND owner_id=? AND sha IS ? RETURNING updated',
      sha,Date.now(),repo.id,repo.owner_id,repo.sha),
    sql(env,'UPDATE signed_commits SET pushed=1 WHERE repo_id=? AND sha=? AND EXISTS '+
      '(SELECT 1 FROM personal_repos WHERE id=? AND sha=?)',repo.id,sha,repo.id,sha)
  ])
  if (!update.results.length) {
    const current=await sql(env,selection+' AND id=?',repo.owner_id,repo.id).first()
    check(current?.sha===sha,409,stale)
    return current
  }
  return {...repo,sha,updated:update.results[0].updated}
}
// A push and D1 cannot be transacted together. Record the signed intent first,
// then recover an interrupted finalization only when Git confirms its SHA.
async function reconcile(env,git,repo) {
  const pending=await sql(env,'SELECT 1 FROM signed_commits WHERE repo_id=? AND pushed=0 AND base IS ? LIMIT 1',repo.id,repo.sha).first()
  if (!pending) return repo
  const head=await git.headSHA(env,storage(repo))
  if (head===repo.sha) return repo
  const known=await sql(env,'SELECT 1 FROM signed_commits WHERE repo_id=? AND sha=? AND base IS ? AND actor_id=?',
    repo.id,head,repo.sha,repo.owner_id).first()
  check(known,409,stale)
  return finalize(env,repo,head)
}
async function commitFile(env,git,auth,user,repo,action,data) {
  check(data.base===repo.sha,409,stale)
  const message=field(data.message,1,160,'Commit message')
  const options=action==='commit/options'
  const timestamp=options?Math.floor(Date.now()/1000):data.timestamp
  const {path,content,base}=data
  const prepared=await git.prepareCommit(env,storage(repo),{handle:user.handle,base,path,content,message,timestamp})
  const {sha}=prepared
  const signed=payload(repo,{base,path,message,timestamp,sha})
  if (options) return json({...await auth.beginSignature(env,user,signed),timestamp,sha})
  const proof=await auth.verifySignature(env,user,signed,data.challengeId,data.credential)
  await sql(env,'INSERT OR IGNORE INTO signed_commits(repo_id,sha,base,actor_id,message,path,timestamp,proof,created) VALUES(?,?,?,?,?,?,?,?,?)',
    repo.id,sha,base,user.id,message,path,timestamp,JSON.stringify(proof),Date.now()).run()
  check(await git.pushCommit(env,storage(repo),prepared)===sha,409,stale)
  await finalize(env,repo,sha)
  return json({sha})
}
async function submit(env,git,auth,repo,data) {
  const {sha}=repo
  check(sha && sha===data.sha,409,stale)
  check(!reserved.has(repo.name),409,'That module is already in the catalog.')
  const summary=field(data.summary,15,1000,'Summary')
  check((await receipt(env,auth,repo,sha)).verified,409,'The signature for this commit could not be verified.')
  const snapshot=await git.inspectRepo(env,storage(repo),sha)
  check(snapshot.sha===sha && snapshot.files.includes('go.mod') &&
    snapshot.files.some(path=>path.endsWith('.go') && !path.endsWith('_test.go')),422,
    'Include go.mod at the repository root and a Go source file.')
  const mod=await git.inspectRepo(env,storage(repo),sha,'go.mod')
  const moduleName='goported.com/'+repo.name
  const declarations=mod.content.split(/\r?\n/).map(line=>line.replace(/\/\/.*$/,'').trim()).filter(line=>/^module\b/.test(line))
  check(declarations.length===1 && declarations[0].replace(/^module\s+/,'')===moduleName,422,'Declare module '+moduleName+' in go.mod.')
  const request=await sql(env,'INSERT OR IGNORE INTO package_requests(id,repo_id,sha,summary,created) '+
    'SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM personal_repos WHERE id=? AND sha=?) RETURNING id',
    crypto.randomUUID(),repo.id,sha,summary,Date.now(),repo.id,sha).first()
  check(request,409,'Check for a pending or completed request, or refresh to see the latest revision.')
  return json({verification:(await view(env,repo)).verification},201)
}

const queueQuery='SELECT q.id,q.sha,q.summary,q.created,r.id AS repo_id,r.name,r.owner_id,a.handle FROM package_requests q '+
  'JOIN personal_repos r ON q.repo_id=r.id JOIN git_accounts a ON a.id=r.owner_id WHERE q.status=\'pending\''
async function review(request,env,git,auth,bearer,id,path,data) {
  const reviewer=await bearer(request)
  check(reviewer.scopes.includes('submissions:review'),403,'A maintainer review credential is required.')
  if (!id) {
    check(!data,405,'Select a request first.')
    const rows=await sql(env,queueQuery+' ORDER BY q.created LIMIT 100').all()
    return json({requests:rows.results})
  }
  const item=await sql(env,queueQuery+' AND q.id=?',id).first()
  check(item,404,'Pending request not found.')
  const repo={id:item.repo_id,owner_id:item.owner_id,name:item.name}
  const {verified}=await receipt(env,auth,repo,item.sha)
  if (!data) {
    const snapshot=await git.inspectRepo(env,storage(repo),item.sha,path)
    check(snapshot.sha===item.sha,409,stale)
    return json({request:item,verified,...snapshot})
  }
  check(item.sha===data.sha,409,stale)
  check(![item.owner_id,item.handle,'@'+item.handle].includes(reviewer.id.toLowerCase()),403,'A different reviewer must decide this request.')
  const {status}=data
  check(['verified','changes'].includes(status),400,'Choose Verify or Request changes.')
  const feedback=field(data.feedback??'',status==='changes'?1:0,1000,'Feedback')
  if (status==='verified') {
    check(verified && !reserved.has(repo.name),409,'Check this signature and module name before verifying.')
    const snapshot=await git.inspectRepo(env,storage(repo),item.sha)
    check(snapshot.sha===item.sha,409,stale)
  }
  // A verified name may have newer verified versions in the same repository.
  const decided=await sql(env,"UPDATE package_requests SET status=?,reviewer=?,feedback=?,decided=? WHERE id=? AND sha=? "+
    "AND status='pending' AND (?='changes' OR NOT EXISTS (SELECT 1 FROM package_requests prior JOIN personal_repos r ON prior.repo_id=r.id "+
    "WHERE prior.status='verified' AND r.name=? AND r.id<>?)) RETURNING status",
    status,reviewer.id,feedback,Date.now(),id,item.sha,status,repo.name,repo.id).first()
  check(decided,409,'This review changed or the module name has already been verified.')
  return json(decided)
}

async function route(request,env,git,auth,bearer) {
  const url=new URL(request.url)
  const write=request.method==='POST'
  check(url.origin===origin && (!write || request.headers.get('origin')===origin),403,'Use the GoPorted Git site.')
  check(write || request.method==='GET',405,'Unsupported method.')
  const action=url.pathname.slice('/review/account/api/'.length)
  const data=write?await readBody(request):null
  if (write && /^(logout|(register|login)\/(options|finish))$/.test(action))
    return auth.authAction(request,env,action,data)
  const path=url.searchParams.get('path')
  const reviewing=action.match(/^review(?:\/([a-f0-9-]{36}))?$/)
  if (reviewing) return review(request,env,git,auth,bearer,reviewing[1],path,data)
  const user=await auth.account(request,env)
  if (!write && action==='me') {
    if (!user || url.searchParams.has('brief')) return json({user,repos:[]})
    const rows=await sql(env,selection+' ORDER BY updated DESC',user.id).all()
    const repos=await Promise.all(rows.results.map(async r=>view(env,await reconcile(env,git,r))))
    return json({user,repos})
  }
  check(user,401,'Sign in to your GoPorted Git account.')
  if (write && action==='repos') return create(env,git,user,data)
  const match=action.match(/^repos\/([a-f0-9-]{36})(?:\/(commit\/(?:options|finish)|verify|proof\/([a-f0-9]{40})))?$/)
  check(match,404,missing)
  const [,id,task,sha]=match
  const owned=await sql(env,selection+' AND id=?',user.id,id).first()
  check(owned,404,missing)
  const repo=await reconcile(env,git,owned)
  if (!write && sha) return json(await receipt(env,auth,repo,sha))
  if (!write && !task) {
    const snapshot=repo.sha?await git.inspectRepo(env,storage(repo),repo.sha,path):{files:[]}
    const rows=await sql(env,'SELECT sha,message,path,created FROM signed_commits WHERE repo_id=? AND pushed=1 ORDER BY created DESC LIMIT 100',id).all()
    return json({repo:await view(env,repo),files:snapshot.files,content:snapshot.content,
      commits:rows.results.map(row=>({...row,handle:user.handle,signed:true}))})
  }
  if (write && task==='verify') return submit(env,git,auth,repo,data)
  if (write && task?.startsWith('commit/')) return commitFile(env,git,auth,user,repo,task,data)
  return json({error:'Unsupported method.'},405)
}
export async function accountAPI(request,env,git=hosted,auth=accounts,bearer=authenticate) {
  try { return await route(request,env,git,auth,bearer) }
  catch(error) {
    if (Number.isInteger(error.status) && error.status>=400 && error.status<500)
      return json({error:error.message},error.status)
    console.error({event:'account_request_failed',type:error.name,status:error.status})
    return json({error:'Git is temporarily unavailable. Refresh and try again.'},503)
  }
}
