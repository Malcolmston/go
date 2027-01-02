import names from '../git-edge/hosted-repos.json' with {type:'json'}
import * as nativeGit from './git.mjs'
import {account} from './account-auth.mjs'

const allowed = new Set(names)
const ok = (obj, status=200) => Response.json(obj,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
class Problem extends Error {
  constructor(status,message) { super(message); this.status=status }
}
function requireThat(value, status, message) { if (!value) throw new Problem(status,message) }
function valid(value,message) { requireThat(value,400,message) }
function current(value,message='This item changed. Reload it and try again.') { requireThat(value,409,message) }
function permitted(condition) { requireThat(condition,403,'This action requires additional permissions.') }
const scope = (actor,key) => actor.scopes.includes('submissions:'+key)
const positive = value => Number.isSafeInteger(value) && value>0
const branchName = v => typeof v==='string' && /^(?!.*(?:\.\.|\/\.|\/\/))[a-zA-Z0-9_][a-zA-Z0-9._\/-]{0,129}$/.test(v) &&
  !/(?:[.\/]|\.lock)$/.test(v) && !v.includes('.lock/') && !/^[0-9a-f]{40}$/i.test(v)
const word = (v,max,required=false) => {
  valid(typeof v==='string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),'Invalid text.')
  const t=v.trim()
  valid(t.length<=max && (!required||t),'Enter text up to '+max+' characters.')
  return t
}
function metadata(data) {
  const title=word(data.title,160,true)
  valid(!/[\r\n]/.test(title),'Use a single line for the title.')
  const body=word(data.body??'',12000)
  const labels=data.labels??[]
  valid(Array.isArray(labels)&&labels.length<=10,'Select at most 10 labels.')
  const unique=new Map()
  for (const entry of labels) {
    const label=word(entry,30,true)
    valid(!/[\r\n]/.test(label),'Invalid label.')
    unique.set(label.toLowerCase(),label)
  }
  const assignee=data.assignee===''?null:data.assignee??null
  valid(assignee===null || (typeof assignee==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,99}$/.test(assignee)),'Invalid assignee.')
  return {title,body,labels:JSON.stringify([...unique.values()]),assignee}
}
export async function readBody(req) {
  valid(/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''),'Submit JSON.')
  const reader=req.body?.getReader()
  valid(reader,'Missing request body.')
  let size=0,raw=''
  const decoder=new TextDecoder()
  for (;;) {
    const {done,value}=await reader.read()
    if(done)break
    size+=value.length
    if(size>65536){await reader.cancel();throw new Problem(413,'Body too large.')}
    raw+=decoder.decode(value,{stream:true})
  }
  let data
  try { data=JSON.parse(raw+decoder.decode()) } catch { throw new Problem(400,'Invalid JSON.') }
  valid(data && typeof data==='object' && !Array.isArray(data),'Expected a JSON object.')
  return data
}
export async function authenticate(request) {
  const authorization=request.headers.get('authorization')
  requireThat(authorization?.startsWith('Bearer ') && authorization.length<512,401,'Sign in with a GoPorted token.')
  // Workers support manual redirect handling across compatibility dates.
  // Do not forward the bearer on redirects. Only a successful response is usable.
  const res=await fetch('https://api.goported.com/v1/auth/me',{headers:{authorization},cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(8000)})
  requireThat(res.status!==401 && res.status!==403,401,'Invalid or expired GoPorted credential.')
  requireThat(res.ok,503,'Account service unavailable.')
  const {id,scopes}=await res.json()
  requireThat(typeof id==='string' && id && Array.isArray(scopes),401,'Account unavailable.')
  return {id,scopes}
}
async function reviewActor(request,env) {
  // Explicit API credentials always take precedence. An invalid token cannot
  // silently fall back to whichever contributor is signed in on this device.
  if (request.headers.has('authorization')) return authenticate(request)
  const user=await account(request,env)
  requireThat(user,401,'Sign in to GoPorted Git to contribute.')
  if (request.method!=='GET') {
    requireThat(request.headers.get('origin')==='https://git.goported.com',403,'Use the GoPorted Git site.')
  }
  return {id:'@'+user.handle,scopes:['submissions:read','submissions:write']}
}
function itemView(row) {
  const {repo,...item}=row
  return {...item,draft:!!item.draft,labels:JSON.parse(item.labels)}
}
function store(env,name) {
  const sql=(q,...args)=>env.DB.prepare(q).bind(...args)
  const item=async number=>{
    const row=await sql('SELECT * FROM items WHERE repo=? AND number=?',name,number).first()
    requireThat(row,404,'Item not found.')
    return row
  }
  const check=(row)=>sql('INSERT INTO require_current(ok) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM items WHERE repo=? AND number=? AND revision=? AND state=?)',
    name,row.number,row.revision,row.state)
  const change=(row,fields,actor,action,body='')=>{
    // Field names are constants selected by server-side action handlers only.
    const now=Date.now()
    const set=Object.keys(fields).map(k=>k+'=?').join(',')
    return [check(row),
      sql('UPDATE items SET '+set+',updated=?,revision=revision+1 WHERE repo=? AND number=?',
        ...Object.values(fields),now,name,row.number),
      sql('INSERT INTO events(repo,number,revision,actor,action,body,created) VALUES(?,?,?,?,?,?,?)',
        name,row.number,row.revision+1,actor,action,body,now)]
  }
  return {sql,item,check,change,batch:statements=>env.DB.batch(statements)}
}

async function lineage(db,leaf) {
  const chain=[leaf]
  let row=leaf
  while (row.parent) {
    row=await db.item(row.parent)
    if (row.state==='merged') break
    current(row.kind==='pull' && row.state==='open','Reopen or finish the parent PR first.')
    chain.unshift(row)
    current(chain.length<=12,'Stacks support up to 12 open pull requests.')
  }
  return chain
}
async function checkChain(git,env,name,chain,base) {
  for(const row of chain) {
    current(row.baseSha===base,'The base changed. Rebase or sync from the bottom of this stack.')
    current(await git.tip(env,name,row.head)===row.sha,'A source branch changed. Sync its PR before continuing.')
    await git.assertForward(env,name,base,row.sha)
    base=row.sha
  }
}
async function refs(git,env,name,db,head,parent) {
  valid(branchName(head)&&head!=='main','Use a hosted branch other than main.')
  let baseSha=await git.tip(env,name,'main')
  if(parent) {
    const p=await db.item(parent)
    current(p.kind==='pull'&&p.state==='open','Choose an open parent pull request.')
    const ancestors=await lineage(db,p)
    current(ancestors.length<12,'Stacks support up to 12 open pull requests.')
    await checkChain(git,env,name,ancestors,baseSha)
    baseSha=p.sha
  }
  const sha=await git.tip(env,name,head)
  await git.assertForward(env,name,baseSha,sha)
  return {baseSha,sha}
}
async function create(env,git,db,name,actor,data) {
  permitted(scope(actor,'write'))
  const {kind}=data
  valid(kind==='issue'||kind==='pull','Choose an issue or pull request.')
  const {title,body,labels,assignee}=metadata(data)
  const pull=kind==='pull'
  const parent=pull ? data.parent??null : null,fixes=pull ? data.fixes??null : null
  valid((parent===null||positive(parent))&&(fixes===null||positive(fixes)),'Invalid item link.')
  valid(data.draft===undefined || typeof data.draft==='boolean','Invalid draft state.')
  if(fixes) valid((await db.item(fixes)).kind==='issue','Link an issue from this repository.')
  const {baseSha,sha}=pull?await refs(git,env,name,db,data.head,parent):{baseSha:null,sha:null}
  const now=Date.now()
  const row=await db.sql(`INSERT INTO items(repo,number,kind,title,body,author,labels,assignee,created,updated,head,sha,baseSha,parent,fixes,draft)
    VALUES(?,(SELECT COALESCE(MAX(number),0)+1 FROM items WHERE repo=?),?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
    name,name,kind,title,body,actor.id,labels,assignee,now,now,pull?data.head:null,sha,baseSha,parent,fixes,pull && data.draft ? 1:0).first()
  return ok({item:itemView(row)},201)
}

function issueClosure(db,name,number,pull,actor) {
  const now=Date.now()
  return [
    db.sql(`INSERT INTO events(repo,number,revision,actor,action,body,created)
      SELECT repo,number,revision+1,?,'close',?,? FROM items WHERE repo=? AND number=? AND kind='issue' AND state='open'`,
      actor,'Closed by merged PR #'+pull,now,name,number),
    db.sql("UPDATE items SET state='closed',updated=?,revision=revision+1 WHERE repo=? AND number=? AND kind='issue' AND state='open'",now,name,number)
  ]
}
async function finish(db,name,lock,merged) {
  const release=db.sql('DELETE FROM merge_locks WHERE repo=? AND op=?',name,lock.op)
  const statements=[db.sql('INSERT INTO require_current(ok) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM merge_locks WHERE repo=? AND op=?)',name,lock.op)]
  for(const n of JSON.parse(lock.members)) {
    const row=await db.item(n)
    current(row.state==='merging')
    statements.push(...db.change(row,{state:merged?'merged':'open'},lock.actor,
      merged?'merge':'merge-failed',merged?'Merged '+row.sha+' into main.':'No change was made to main. Check branch tips and retry.'))
    if(merged && row.fixes) statements.push(...issueClosure(db,name,row.fixes,n,lock.actor))
  }
  return db.batch([...statements,release])
}
async function merge(env,git,db,name,actor,leaf,data) {
  permitted(scope(actor,'publish'))
  current(leaf.kind==='pull' && data.sha===leaf.sha,'Confirm the exact PR commit.')
  const getLock=()=>db.sql('SELECT * FROM merge_locks WHERE repo=?',name).first()
  let lock=await getLock()
  const target=leaf.number
  if(leaf.state==='merging') {
    current(lock?.target===target && lock.action===data.action,'Recover the merge from its original stack tip.')
    // A Worker may have stopped after the ref write but before finalizing D1.
    const now=await git.tip(env,name,'main')
    if(now===leaf.sha) {
      await finish(db,name,lock,true)
      return ok({item:itemView(await db.item(target))})
    }
    current(Date.now()-lock.started>120000,'A merge is in progress. Refresh shortly.')
    // Resolve a failed write without issuing a second push on a stale request.
    const root=await db.item(JSON.parse(lock.members)[0])
    current(now===root.baseSha,'Main moved during recovery. Maintainer inspection is required.')
    await finish(db,name,lock,false)
    throw new Problem(409,'Recovered the open PRs. Review the current tips and retry.')
  }
  current(!lock,'Another merge is in progress for this repository.')
  current(leaf.state==='open','Only open PRs can be merged.')
  const chain=await lineage(db,leaf)
  current(chain.length===1 || data.action==='merge-stack','Merge the parent first or merge the entire stack.')
  for(const pr of chain) {
    current(!pr.draft && pr.review==='approved' && pr.reviewer && pr.author!==pr.reviewer,
      'PR #'+pr.number+' must be ready and independently approved.')
  }
  const main=await git.tip(env,name,'main')
  await checkChain(git,env,name,chain,main)
  lock={op:crypto.randomUUID(),target,action:data.action,members:JSON.stringify(chain.map(r=>r.number)),actor:actor.id,started:Date.now()}
  // Lock every reviewed revision in one D1 transaction before the Git CAS.
  await db.batch([
    db.sql('INSERT INTO merge_locks(repo,op,target,action,members,actor,started) VALUES(?,?,?,?,?,?,?)',
      name,lock.op,target,lock.action,lock.members,actor.id,lock.started),
    ...chain.flatMap(row=>db.change(row,{state:'merging'},actor.id,'merging','Target '+leaf.sha))
  ])
  try {
    // Only the reviewed chain tip is written, even for multi-PR stacks.
    for(const row of chain) current(await git.tip(env,name,row.head)===row.sha,'Source branch moved.')
    await git.advance(env,name,main,leaf.sha)
  } catch (e) {
    const actual=await git.tip(env,name,'main').catch(()=>null)
    if(actual!==leaf.sha) {
      if(actual===main || (actual && e.status===409)) await finish(db,name,lock,false)
      else throw new Problem(503,'Unable to verify main. Retry from the stack tip to reconcile the merge.')
      throw e
    }
  }
  await finish(db,name,lock,true)
  return ok({item:itemView(await db.item(target)),merged:chain.map(r=>r.number)})
}

async function act(env,git,db,name,actor,n,data) {
  const row=await db.item(n)
  const action=data.action
  current(positive(data.revision) && row.revision===data.revision)
  if(action==='merge'||action==='merge-stack')return merge(env,git,db,name,actor,row,data)
  current(row.state!=='merging','Merge in progress.')
  const pull=row.kind==='pull'
  const edit=scope(actor,'publish') || (scope(actor,'write') && actor.id===row.author)
  const reset={review:'pending',reviewer:null}
  let fields,body=''
  if(action==='comment') {
    permitted(scope(actor,'write')||scope(actor,'review')||scope(actor,'publish'))
    body=word(data.body,6000,true)
    fields={comments:row.comments+1}
  } else if(action==='approve'||action==='changes') {
    permitted(scope(actor,'review'))
    requireThat(actor.id!==row.author,403,'Authors cannot review their own PRs.')
    current(pull && row.state==='open' && !row.draft && data.sha===row.sha,'Review requires an open, ready PR and its current SHA.')
    body=word(data.body??'',6000,action==='changes')
    await checkChain(git,env,name,await lineage(db,row),await git.tip(env,name,'main'))
    fields={review:action==='approve'?'approved':'changes',reviewer:actor.id}
  } else {
    permitted(edit)
    current(row.state!=='merged','Merged pull requests are final.')
    if(action==='edit') {
      fields={...metadata(data),...(pull?reset:{})}
    } else if(action==='close'||action==='reopen') {
      current(row.state===(action==='close'?'open':'closed'),'State already changed.')
      fields={state:action==='close'?'closed':'open',...(pull?reset:{})}
    } else if(action==='ready') {
      current(pull && row.state==='open' && row.draft,'Only an open draft can be marked ready.')
      fields={draft:0,...reset}
    } else if(action==='sync') {
      current(pull && row.state==='open','Open this pull request before syncing.')
      const parent=row.parent && (await db.item(row.parent)).state!=='merged'?row.parent:null
      const next=await refs(git,env,name,db,row.head,parent)
      current(next.sha!==row.sha || next.baseSha!==row.baseSha,'This PR already has the latest branch tips.')
      fields={...next,...reset}
      body='Updated '+row.sha+' to '+next.sha+' on '+next.baseSha
    } else throw new Problem(400,'Unknown action.')
  }
  await db.batch(db.change(row,fields,actor.id,action,body))
  return ok({item:itemView(await db.item(n))})
}

async function route(request,env,git,auth) {
  const url=new URL(request.url)
  const match=url.pathname.match(/^\/review\/api\/([a-z0-9_-]+)\/(me|items|summary|branches)(?:\/([1-9]\d{0,8})(\/diff)?)?\/?$/)
  requireThat(match && allowed.has(match[1]),404,'Repository or route not found.')
  const [,name,path,num,diff]=match
  const db=store(env,name)
  const id=Number(num)
  requireThat(!num || path==='items',404,'Unknown route.')
  if(request.method==='GET') {
    if(path==='me') return ok(await auth(request,env))
    if(path==='branches')return ok({branches:await git.branches(env,name)})
    if(path==='summary') {
      return ok(await db.sql(`SELECT COUNT(CASE WHEN kind='issue' THEN 1 END) issues,
        COUNT(CASE WHEN kind='pull' THEN 1 END) pulls,
        COUNT(CASE WHEN kind='pull' AND EXISTS(SELECT 1 FROM items child WHERE child.repo=items.repo
            AND child.parent=items.number AND child.state IN ('open','merging'))
            AND NOT EXISTS(SELECT 1 FROM items parent WHERE parent.repo=items.repo AND parent.number=items.parent
            AND parent.state IN ('open','merging')) THEN 1 END) stacks
        FROM items WHERE repo=? AND state IN ('open','merging')`,name).first())
    }
    if(!num) {
      const page=Number(url.searchParams.get('page')||1)
      valid(positive(page)&&page<=100000,'Invalid page.')
      const [count,rows]=await db.batch([
        db.sql('SELECT COUNT(*) total FROM items WHERE repo=?',name),
        db.sql('SELECT * FROM items WHERE repo=? ORDER BY updated DESC, number DESC LIMIT 100 OFFSET ?',name,(page-1)*100)
      ])
      return ok({items:rows.results.map(itemView),total:count.results[0].total})
    }
    const item=itemView(await db.item(id))
    if(diff) {
      valid(item.kind==='pull','Only pull requests have diffs.')
      return ok(await git.compare(env,name,item.baseSha,item.sha))
    }
    const events=await db.sql('SELECT actor,action,body,created FROM events WHERE repo=? AND number=? ORDER BY revision DESC LIMIT 200',name,id).all()
    return ok({item,events:events.results.reverse()})
  }
  requireThat(request.method==='POST' && !diff && ['items','branches'].includes(path),405,'Unsupported method.')
  const actor=await auth(request,env)
  const data=await readBody(request)
  if(path==='branches') {
    permitted(scope(actor,'publish'))
    valid(branchName(data.name) && data.name.startsWith('review/') && branchName(data.from),'Use a review/ branch name and an existing base.')
    const sha=await git.tip(env,name,data.from)
    await git.createBranch(env,name,data.name,sha)
    return ok({branch:{name:data.name,sha}},201)
  }
  return num?act(env,git,db,name,actor,id,data):create(env,git,db,name,actor,data)
}

export async function api(request,env,git=nativeGit,auth=reviewActor) {
  try { return await route(request,env,git,auth) }
  catch(e) {
    if(e instanceof Problem || (Number.isInteger(e.status)&&e.status>=400&&e.status<=599)) return ok({error:e.message},e.status)
    if(/current_revision|UNIQUE constraint|CHECK constraint/i.test(e.message))
      return ok({error:'Item changed or the branch already has an open PR. Refresh and retry.'},409)
    console.error({event:'review_request_failed',type:e.name})
    return ok({error:'Review service temporarily unavailable.'},503)
  }
}
