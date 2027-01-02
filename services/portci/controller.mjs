import repos from '../git-edge/hosted-repos.json' with {type:'json'}
import historical from '../git-edge/legacy-versions.json' with {type:'json'}
import tags from './legacy-tags.json' with {type:'json'}
import {publish,stageReceipt} from './publish.mjs'
import {dashboard,dashboardClient} from './dashboard.mjs'
import {observe,recordFailure,recordRunner,traceResponse,traceStatement} from './trace.mjs'

const enc = new TextEncoder()
const sql = (env, query, ...args) => args.length ? env.DB.prepare(query).bind(...args) : env.DB.prepare(query)
const json = (value,status=200) => Response.json(value,{status,headers:{'cache-control':'no-store'}})
const refSHA = ref => ref?.peeledHash || ref?.hash
const tagName = version => 'refs/tags/' + version
const SHA = /^[0-9a-f]{40}$/
const VERSION = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
const key = (run,digest) => 'portci/staged/' + run.id + '/' + digest
async function hash(bytes) {
  const result = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(result),v => v.toString(16).padStart(2,'0')).join('')
}
class Problem extends Error {}
function requireOK(condition, message) {
  if (!condition) throw new Problem(message)
}
function moduleName(name,version) {
  const match = VERSION.exec(version)
  if (!match || version.length > 128 || match[4]?.split('.').some(x => /^0\d+$/.test(x))) return null
  return 'goported.com/' + name + (['0','1'].includes(match[1]) ? '' : '/v' + match[1])
}
async function config(repo, ref) {
  const blob = await repo.readFile({ref,path:'.goported/ci.yml'})
  requireOK(blob && blob.size > 0 && blob.size <= 65536, 'Missing or oversized .goported/ci.yml')
  return new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer())
}
async function current(env,run,withConfig=false,entries) {
  requireOK(repos.includes(run.repo) && moduleName(run.repo,run.version)===run.module && SHA.test(run.sha),'Invalid release identity')
  requireOK(run.dry===1 || !(historical[run.module]?.includes(run.version) || tags[run.repo]?.includes(run.version)), 'Historical version reserved')
  const repo = await env.HOSTED_GIT.get(run.repo)
  try {
    const ref = tagName(run.version)
    const page = await observe(entries,'tag','Read Git tag',() => repo.listRefs({prefix:ref,limit:100}), 'Read ' + ref)
    await observe(entries,'commit','Verify revision',() => {
      requireOK(refSHA(page.refs.find(x=>x.name===ref))===run.sha,'Tag moved or disappeared')
    }, 'The tag resolves to ' + run.sha)
    if (withConfig) {
      const revision=run.dry ? 'main' : run.sha
      return await observe(entries,'config','Read pipeline definition',() => config(repo,revision),
        data => 'Read .goported/ci.yml at ' + revision + ' (' + enc.encode(data).length + ' bytes)')
    }
  } finally { repo[Symbol.dispose]?.() }
}

// A read-only preflight on main. Only the container can validate a release tag.
async function preflight(repo,ref) {
  let cursor, license=false, module=false, pages=0
  do {
    const tree=await repo.readTree({ref,path:'',limit:200,...(cursor?{cursor}:{})})
    requireOK(tree && ++pages<=25,'Cannot inspect repository root')
    for (const entry of tree.entries) {
      if (!['100644','100755'].includes(String(entry.mode))) continue
      if (/^(LICENSE|LICENCE|COPYING)(\.[A-Za-z0-9_-]+)?$/i.test(entry.name)) license=true
      if (entry.name==='go.mod') module=true
    }
    cursor=tree.cursor
  } while(cursor && !(license && module))
  return !module ? 'Missing root go.mod' : !license ? 'Missing root license file' : null
}

async function scan(env,name) {
  let repo, problem=null, configured=0
  const now=Date.now()
  try {
    repo=await env.HOSTED_GIT.get(name)
    let cursor, pages=0, head
    do {
      const page=await repo.listRefs({limit:100,...(cursor ? {cursor} : {})})
      head ||= refSHA(page.refs.find(r=>r.name==='refs/heads/main')) || page.head?.hash
      for (const ref of page.refs) {
        if (!ref.name.startsWith('refs/tags/')) continue
        const version=ref.name.slice(10), sha=refSHA(ref), module=moduleName(name,version)
        if (!module || !SHA.test(sha) || tags[name]?.includes(version) || historical[module]?.includes(version)) continue
        await sql(env,'INSERT INTO runs(id,repo,module,version,sha,created,updated) VALUES(?,?,?,?,?,?,?) ON CONFLICT(repo,version,dry) DO NOTHING',
          crypto.randomUUID(),name,module,version,sha,now,now).run()
      }
      cursor=page.cursor
      requireOK(++pages <= 50,'Ref page limit reached')
    } while (cursor)
    await config(repo,head || 'main')
    configured=1
    problem=await preflight(repo,head || 'main')
  } catch (e) {
    problem=e instanceof Problem ? e.message : 'Git scan failed'
    console.error('PortCI scan',name,String(e).slice(0,160))
  } finally { repo?.[Symbol.dispose]?.() }
  await sql(env,'INSERT OR REPLACE INTO repos(repo,checked,configured,problem) VALUES(?,?,?,?)',name,now,configured,problem).run()
}

// Only retry transport errors. Validation errors and publication never enter
// this loop. Each attempt receives the same pinned request in a fresh DO.
async function dispatch(env,body) {
  const started=Date.now()
  for (let attempt=0;attempt<3;attempt++) {
    try {
      const stub=env.RUNNER.get(env.RUNNER.newUniqueId())
      const response=await stub.fetch('https://runner/run',{
        method:'POST',headers:{'content-type':'application/json'},body
      })
      if (![502,503,504].includes(response.status)) return response
      await response.body?.cancel()
    } catch (err) {
      console.error('PortCI dispatch failed',err.name)
    }
    // A last full 350s validation must fit within the 10-minute lease.
    if (attempt===2 || Date.now()-started>180000) break
    await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))
  }
  throw new Problem('Runner unavailable after transport retries')
}

async function validate(env,run,entries) {
  const config=await current(env,run,true,entries)
  const identity={module:run.module,version:run.version,commit:run.sha}
  const response=await dispatch(env,JSON.stringify({...identity,config,dryRun:Boolean(run.dry)}))
  const result=await response.json()
  recordRunner(entries,result?.trace)
  requireOK(response.ok && result.ok===true && result.dryRun===Boolean(run.dry),
    typeof result.error==='string' ? result.error.slice(0,160) : 'Runner validation failed')
  const input={...identity,source:result.source,files:result.files}
  const digest=await observe(entries,'receipt','Verify release receipt',async () => {
    const receipt=await stageReceipt(input)
    return hash(enc.encode(JSON.stringify(receipt)))
  }, value => 'Receipt SHA-256 ' + value)
  if (!run.dry) {
    await observe(entries,'receipt','Stage release',async () => {
      await current(env,run)
      const object=await env.ARTIFACTS.put(key(run,digest),JSON.stringify(input))
      requireOK(object,'Staging write failed')
    }, 'Stored the verified release for owner review.')
  }
  return {state:run.dry ? 'verified' : 'pending',digest}
}

async function promote(env,run,entries) {
  const {input,receipt}=await observe(entries,'publish','Verify approval and staged bytes',async () => {
    requireOK(run.dry===0 && run.owner===env.OWNER && run.approved && run.digest, 'Approval missing')
    const audit=await sql(env,'SELECT * FROM approvals WHERE id=?',run.id).first()
    requireOK(audit && audit.principal===run.owner && audit.at===run.approved && audit.sha===run.sha && audit.digest===run.digest,'Approval mismatch')
    const stored=await env.ARTIFACTS.get(key(run,run.digest))
    requireOK(stored,'Staged release missing')
    const input=await stored.json()
    requireOK(input.module===run.module && input.version===run.version && input.commit===run.sha,'Release identity changed')
    const receipt=await stageReceipt(input)
    requireOK(await hash(enc.encode(JSON.stringify(receipt)))===run.digest,'Staged bytes changed')
    await current(env,run)
    return {input,receipt}
  }, 'Confirmed the approval, commit and receipt digest.')
  await observe(entries,'publish','Publish to R2',() => publish(env.ARTIFACTS,input),
    'Verified the release files and registry index.')
  const escaped=run.version.replace(/[A-Z]/g,c=>'!'+c.toLowerCase())
  for (const [ext,meta] of Object.entries(receipt.files)) {
    const url='https://repository.goported.com/'+run.module+'/@v/'+escaped+'.'+ext
    await observe(entries,'publish','Verify registry .'+ext,async () => {
      const r=await fetch(url,{redirect:'error',cache:'no-store'})
      requireOK(r.ok && r.headers.get('x-goported-source')==='published-r2' &&
        await hash(await r.arrayBuffer())===meta.sha256,'Registry read-back failed for .'+ext)
      return r.status
    }, code => 'GET ' + url + ' returned HTTP ' + code + '. SHA-256 matched.')
  }
  return {state:'published',digest:run.digest}
}

async function work(env) {
  // Claim exactly one run. Fencing by lease prevents late workers updating a retry.
  const now=Date.now(), lease=crypto.randomUUID()
  const row=await sql(env,`SELECT * FROM runs WHERE state IN ('approved','queued')
    OR (state IN ('publishing','validating') AND updated<?)
    ORDER BY CASE WHEN state IN ('approved','publishing') THEN 0 ELSE 1 END, updated LIMIT 1`,now-600000).first()
  if (!row) return
  const publishing=['approved','publishing'].includes(row.state)
  const claim=await sql(env,'UPDATE runs SET state=?, lease=?, updated=?, error=NULL WHERE id=? AND state=? AND updated=?',
    publishing?'publishing':'validating',lease,now,row.id,row.state,row.updated).run()
  if (claim.meta.changes!==1) return
  const entries=[]
  let result,error=null
  try { result=await (publishing ? promote(env,row,entries) : validate(env,row,entries)) }
  catch (e) {
    console.error('PortCI job',row.id,String(e).slice(0,230))
    result={state:publishing?'publish_failed':'failed',digest:row.digest}
    error=e instanceof Problem ? e.message : (publishing?'Publication or verification failed':'Runner or staging unavailable')
    recordFailure(entries,publishing ? 'publish' : 'validate',error)
  }
  const [,finished]=await env.DB.batch([
    traceStatement(env.DB,row.id,lease,publishing,entries),
    sql(env,'UPDATE runs SET state=?, digest=?, error=?, lease=NULL, updated=? WHERE id=? AND lease=?',
      result.state,result.digest,error,Date.now(),row.id,lease)
  ])
  if (finished.meta.changes===1 && result.state==='published') {
    await env.ARTIFACTS.delete(key(row,row.digest))
  }
}

export async function tick(env, scheduledTimeMs) {
  const slice=Math.floor(scheduledTimeMs / 60000)%5
  const batch=repos.filter((_,i)=>i%5===slice)
  for (let i=0;i<batch.length;i+=4) await Promise.all(batch.slice(i,i+4).map(name=>scan(env,name)))
  await work(env)
}

async function mutation(request,env,id,action) {
  const authorization=request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return json({error:'Bearer token required'},401)
  const auth=await fetch('https://api.goported.com/v1/auth/me',{headers:{authorization},redirect:'error',cache:'no-store'})
  if (!auth.ok) return json({error:'Authentication failed'},401)
  const user=await auth.json()
  if (!env.OWNER || user.id!==env.OWNER || !Array.isArray(user.scopes) || !user.scopes.includes('submissions:publish'))
    return json({error:'Owner publishing permission required'},403)
  if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length'))>1024)
    return json({error:'Expected a small JSON object'},400)
  const data=await request.json().catch(()=>null)
  if (!data || typeof data.commit!=='string' || !SHA.test(data.commit)) return json({error:'Full commit SHA required'},400)
  const row=await sql(env,'SELECT * FROM runs WHERE id=?',id).first()
  if (!row || row.dry || row.sha!==data.commit) return json({error:'Run cannot be approved or retried'},409)
  const now=Date.now()
  if (action==='retry' && (row.state==='failed' || (row.state==='publish_failed' && row.digest===data.digest))) {
    const update=await sql(env,'UPDATE runs SET state=?, updated=?, error=NULL WHERE id=? AND state=? AND dry=0',
      row.state==='failed'?'queued':'approved',now,id,row.state).run()
    return update.meta.changes===1 ? json({id,retried:true},202) : json({error:'Run changed'},409)
  }
  if (action!=='approve' || row.state!=='pending' || !row.digest || data.digest!==row.digest)
    return json({error:'Pending run and exact receipt digest required'},409)
  try { await current(env,row) } catch { return json({error:'Cannot confirm tagged commit'},409) }
  const [changed]=await env.DB.batch([
    sql(env,`UPDATE runs SET state='approved',owner=?,approved=?,updated=?
       WHERE id=? AND state='pending' AND sha=? AND digest=? AND dry=0`,user.id,now,now,id,row.sha,row.digest),
    sql(env,`INSERT INTO approvals(id,sha,digest,principal,at)
      SELECT id,sha,digest,owner,approved FROM runs WHERE id=? AND state='approved' AND approved=? AND owner=?
      ON CONFLICT(id) DO NOTHING`,id,now,user.id)
  ])
  return changed.meta.changes===1 ? json({id,state:'approved'},202) : json({error:'Run changed'},409)
}

export async function handle(request,env,viewSource) {
  const url=new URL(request.url)
  if (url.hostname!=='git.goported.com' || url.protocol!=='https:') return json({error:'Invalid origin'},400)
  if (env.LIMIT && !(await env.LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'local'})).success)
    return json({error:'Slow down'},429)
  const path=url.pathname, match=path.match(/^\/ci\/runs\/([a-f0-9-]{36})\/(approve|retry)$/)
  if (match && request.method==='POST') return mutation(request,env,match[1],match[2])
  if (!['GET','HEAD'].includes(request.method)) return json({error:'Method not allowed'},405)
  const trace=path.match(/^\/ci\/runs\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/trace$/)
  if (trace) return traceResponse(env,trace[1],request)
  if (path==='/ci/view.js' || path==='/ci/dashboard.js') {
    const body=path==='/ci/view.js' ? viewSource : dashboardClient
    return new Response(request.method==='HEAD' ? null : body,{headers:{
      'content-type':'text/javascript; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'
    }})
  }
  if (!['/ci','/ci/','/ci/runs','/ci/health','/ci/repos'].includes(path)) return json({error:'Not found'},404)
  const coverage=await sql(env,`SELECT COUNT(*) scanned, COALESCE(SUM(configured),0) configured, MAX(checked) latest, MIN(checked) oldest FROM repos`).first()
  coverage.total=repos.length
  if (path==='/ci/health') return json({service:'PortCI',coverage})
  if (path==='/ci/repos') return json({coverage,repos:(await sql(env,'SELECT * FROM repos ORDER BY repo').all()).results})
  const runs=(await sql(env,`SELECT id,repo,module,version,sha,state,dry,digest,created,updated,approved,error,
    EXISTS(SELECT 1 FROM run_traces WHERE run_id=runs.id) AS traced
    FROM runs ORDER BY (state='pending') DESC,updated DESC LIMIT 150`).all()).results
  if (path==='/ci/runs') return json({coverage,runs})
  const issues=(await sql(env,'SELECT repo,problem FROM repos WHERE problem IS NOT NULL ORDER BY problem,repo').all()).results
  return new Response(dashboard(runs,coverage,issues),{headers:{
    'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',
    'content-security-policy':"default-src 'none'; connect-src https://git.goported.com/ci/runs/; script-src https://git.goported.com/ci/view.js https://git.goported.com/ci/dashboard.js; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  }})
}
