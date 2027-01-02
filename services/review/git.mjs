// All object reads use the repository capability. Only two operations can
// write: compare-and-swap main to a descendant, or create a new review ref.
import hosted from '../git-edge/hosted-repos.json' with {type:'json'}

const ORIGIN='https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'
const HEADS='refs/heads/'
const ZERO='0'.repeat(40)
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
const permitted=new Set(hosted)
class GitError extends Error {
  constructor(status,message) { super(message); this.status=status }
}
function check(ok,status,message) { if (!ok) throw new GitError(status,message) }
function objectID(id) {
  check(typeof id==='string' && /^[a-f0-9]{40}$/.test(id) && id!==ZERO,400,'Invalid Git commit ID')
  return id
}
function validBranch(name) {
  return typeof name==='string' && name.length<=180 && /^[a-zA-Z0-9_][a-zA-Z0-9._/-]*$/.test(name)
    && !name.includes('..') && !name.endsWith('.') &&
    name.split('/').every(p=>p && !p.startsWith('.') && !p.endsWith('.lock'))
}
async function withRepo(env,name,fn) {
  check(permitted.has(name),404,'Unknown hosted repository')
  let repo
  try {
    repo=await env.HOSTED_GIT.get(name)
    return await fn(repo)
  } catch (err) {
    if (err instanceof GitError) throw err
    throw new GitError(502,'Hosted Git temporarily unavailable')
  } finally {
    try { repo?.[Symbol.dispose]?.() } catch {}
  }
}

export async function branches(env,name) {
  return withRepo(env,name,async repo=>{
    const result=[]
    let cursor
    do {
      const page=await repo.listRefs({prefix:HEADS,limit:100,...(cursor?{cursor}:{})})
      for (const ref of page.refs) {
        const short=ref.name.slice(HEADS.length)
        if (ref.name.startsWith(HEADS) && validBranch(short)) result.push({name:short,sha:objectID(ref.hash)})
      }
      cursor=page.cursor
    } while(cursor && result.length<1000)
    return result.sort((a,b)=>Number(b.name==='main')-Number(a.name==='main') || a.name.localeCompare(b.name))
  })
}
async function findTip(repo,branch) {
  check(validBranch(branch),400,'Invalid branch name')
  const prefix=HEADS+branch
  const page=await repo.listRefs({prefix,limit:1})
  const item=page.refs.find(r=>r.name===prefix)
  return item ? objectID(item.hash) : null
}
export async function tip(env,name,branch) {
  return withRepo(env,name,async repo=>{
    const sha=await findTip(repo,branch)
    check(sha,404,'Branch not found')
    return sha
  })
}

async function commit(repo,sha) {
  const obj=await repo.readCommit(objectID(sha))
  check(obj?.hash===sha && Array.isArray(obj.parents),409,'Commit unavailable in this repository')
  return obj
}

// A valid parent path proves ancestry even when a commit has multiple parents.
// No inference from author dates, the ref name, or a truncated history listing.
async function ancestry(repo,base,head) {
  objectID(base); objectID(head)
  check(base!==head,409,'No new commits to merge')
  await commit(repo,base)
  const queue=[head], child=new Map([[head,null]]), metadata=new Map()
  for (let i=0;i<queue.length;i++) {
    check(i<256,422,'History exceeds the review limit of 256 commits')
    const sha=queue[i], obj=await commit(repo,sha)
    metadata.set(sha,obj)
    if (obj.parents.includes(base)) {
      const commits=[]
      let path=sha, truncated=false
      while (path) {
        const item=metadata.get(path)
        truncated ||= item.parents.length>1
        commits.push({sha:path,message:String(item.message).slice(0,1024)})
        path=child.get(path)
      }
      return {commits,truncated}
    }
    for (const p of obj.parents) {
      if (child.has(p)) continue
      check(queue.length<1024,422,'History is too complex to review')
      queue.push(objectID(p)); child.set(p,sha)
    }
  }
  throw new GitError(409,'Cannot fast-forward. Rebase onto the latest base branch and refresh the review.')
}

export async function assertForward(env,name,baseSha,headSha) {
  await withRepo(env,name,repo=>ancestry(repo,baseSha,headSha))
  return true
}

// Recursively compare only changed subtrees. Never report entries as deleted
// merely because a listing was truncated by a pagination or backfill limit.
async function tree(repo,ref,path,state) {
  const entries=new Map()
  if (!ref) return entries
  let cursor
  do {
    if (++state.pages>80) return null
    const page=await repo.readTree({ref,path,limit:1000,...(cursor?{cursor}:{})})
    if (!page || (page.truncated&&!page.cursor) || page.incomplete) return null
    for (const e of page.entries) entries.set(e.name,e)
    if (entries.size>5000) return null
    cursor=page.cursor
  } while(cursor)
  return entries
}
async function changes(repo,a,b,path,state,depth=0) {
  if (depth>24 || state.paths.length>=96 || state.pages>=80) {state.truncated=true;return}
  const left=await tree(repo,a,path,state), right=await tree(repo,b,path,state)
  if (!left || !right) {state.truncated=true;return}
  for (const part of [...new Set([...left.keys(),...right.keys()])].sort()) {
    if (state.paths.length>=96 || state.pages>=80) {state.truncated=true;break}
    const old=left.get(part), next=right.get(part)
    if (old?.hash===next?.hash && old?.mode===next?.mode) continue
    const full=path ? path+'/'+part : part
    const ad=old?.type==='tree', bd=next?.type==='tree'
    if (ad || bd) await changes(repo,ad?a:null,bd?b:null,full,state,depth+1)
    const l=ad?null:old, r=bd?null:next
    if (l || r) state.paths.push({path:full,l,r})
  }
}

async function lines(repo,e,state) {
  if (!e) return []
  if (e.mode==='160000') return ['Subproject commit '+e.hash+'\n']
  if (!Number.isSafeInteger(e.size) || e.size<0 || e.size>32768 || e.size>state.remaining) return null
  if (!e.size) return []
  const blob=await repo.readBlob(objectID(e.hash))
  if (!blob || blob.size!==e.size) return null
  state.remaining-=e.size
  let text
  try { text=decoder.decode(await blob.arrayBuffer()) } catch { return null }
  if (text.includes('\0')) return null
  const rows=text.match(/[^\n]*\n|[^\n]+$/g) || []
  return rows.length<=1600 ? rows : null
}

// Trim matching ends, then calculate a bounded longest common subsequence
// for the middle. Emit unified hunks with three surrounding lines of context.
function patchFor(path,l,r,a,b,state) {
  let start=0,n=a.length,m=b.length
  while (start<n && start<m && a[start]===b[start]) start++
  while (n>start && m>start && a[n-1]===b[m-1]) {n--;m--}
  const width=m-start+1, cells=(n-start+1)*width
  if (cells>500000 || cells>state.cells) return null
  state.cells-=cells
  const length=new Uint16Array(cells)
  const index=(i,j)=>(i-start)*width+j-start
  for (let i=n-1;i>=start;i--) for (let j=m-1;j>=start;j--) {
    const k=index(i,j)
    length[k]=a[i]===b[j]?1+length[k+width+1]:Math.max(length[k+1],length[k+width])
  }
  const rows=[], hunks=[]
  let additions=0,deletions=0,i=0,j=0
  function add(kind,line) {
    if (kind!==' ') {
      const last=hunks.at(-1), lo=Math.max(0,rows.length-3)
      if (last && last.end>=lo) last.end=rows.length+4
      else hunks.push({lo,end:rows.length+4})
    }
    rows.push({kind,line,i,j})
    if (kind!=='+') i++; else additions++
    if (kind!=='-') j++; else deletions++
  }
  while(i<start) add(' ',a[i])
  while(i<n || j<m) {
    if (i<n && j<m && a[i]===b[j]) add(' ',a[i])
    else if (j===m || (i<n && length[index(i+1,j)]>=length[index(i,j+1)])) add('-',a[i])
    else add('+',b[j])
  }
  while(i<a.length) add(' ',a[i])
  const safe=s=>/[\x00-\x1f"\\]/.test(s)?JSON.stringify(s):s
  let patch=''
  if (l?.mode!==r?.mode) {
    if (!l) patch+='new file mode '+r.mode+'\n'
    else if (!r) patch+='deleted file mode '+l.mode+'\n'
    else patch+='old mode '+l.mode+'\nnew mode '+r.mode+'\n'
  }
  if (hunks.length) patch+='--- '+(l?safe('a/'+path):'/dev/null')+'\n+++ '+(r?safe('b/'+path):'/dev/null')+'\n'
  for (const {lo,end} of hunks) {
    const group=rows.slice(lo,end)
    const old=group.filter(x=>x.kind!=='+').length, next=group.filter(x=>x.kind!=='-').length
    patch+='@@ -'+(group[0].i+Number(old>0))+','+old+' +'+(group[0].j+Number(next>0))+','+next+' @@\n'
    for (const row of group) patch+=row.kind+row.line+(row.line.endsWith('\n')?'':'\n\\ No newline at end of file\n')
  }
  return {additions,deletions,patch}
}

export async function compare(env,name,baseSha,headSha) {
  return withRepo(env,name,async repo=>{
    const {commits,truncated}=await ancestry(repo,baseSha,headSha)
    const state={pages:0,paths:[],remaining:300000,cells:2000000,truncated}
    await changes(repo,baseSha,headSha,'',state)
    const files=[]
    for (const {path,l,r} of state.paths) {
      const status=!l?'added':!r?'deleted':'modified'
      const a=await lines(repo,l,state), b=await lines(repo,r,state)
      const diff=a&&b?patchFor(path,l,r,a,b,state):null
      if (!diff) state.truncated=true
      files.push({path,status,...(diff||{additions:0,deletions:0,patch:null})})
    }
    return {files,truncated:state.truncated,commits}
  })
}

// Git wire protocol v0. Both objects already reside on this exact remote.
// git pack-objects --stdout </dev/null yields this empty v2 pack, including
// its standard trailer. No user supplied bytes enter the packfile.
const emptyPack=new Uint8Array([80,65,67,75,0,0,0,2,0,0,0,0,2,157,8,130,59,216,168,234,181,16,173,106,199,92,130,60,253,62,211,30])
function requestBody(oldSha,newSha,ref) {
  const command=oldSha+' '+newSha+' '+ref+'\0report-status\n'
  const header=encoder.encode((command.length+4).toString(16).padStart(4,'0')+command+'0000')
  const bytes=new Uint8Array(header.length+emptyPack.length)
  bytes.set(header); bytes.set(emptyPack,header.length)
  return bytes
}
async function accepted(response,ref) {
  if (response.status!==200 || !response.body) {await response.body?.cancel();return false}
  const reader=response.body.getReader()
  const bytes=new Uint8Array(16384)
  let total=0
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      if (total+value.length>bytes.length) return false
      bytes.set(value,total)
      total+=value.length
    }
  } finally { await reader.cancel().catch(()=>{}) }
  const frames=[]
  let pos=0
  while (pos+4<=total) {
    const tag=decoder.decode(bytes.subarray(pos,pos+4))
    if (!/^[a-f0-9]{4}$/i.test(tag)) return false
    const size=parseInt(tag,16)
    if (!size) return pos+4===total && frames.length===2 &&
      frames[0]==='unpack ok' && frames[1]==='ok '+ref
    if (size<4 || pos+size>total) return false
    frames.push(decoder.decode(bytes.subarray(pos+4,pos+size)).replace(/\n$/,''))
    pos+=size
  }
  return false
}

async function update(env,name,branch,oldSha,newSha) {
  return withRepo(env,name,async repo=>{
    const ref=HEADS+branch
    check((await findTip(repo,branch) || ZERO)===oldSha,409,'The target branch changed. Refresh the review.')
    const token=await repo.createToken('write',60)
    try {
      check(token?.plaintext,502,'Git write access unavailable')
      const result=await fetch(ORIGIN+name+'.git/git-receive-pack',{
        method:'POST',redirect:'manual',signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+token.plaintext,
          'content-type':'application/x-git-receive-pack-request',
          accept:'application/x-git-receive-pack-result','accept-encoding':'identity'},
        body:requestBody(oldSha,newSha,ref)
      })
      check(await accepted(result,ref),409,'Git rejected the update. Refresh the target branch.')
    } finally {
      if (token?.id) {try {await repo.revokeToken(token.id)} catch {}}
    }
  })
}

export async function advance(env,name,baseSha,headSha) {
  await assertForward(env,name,baseSha,headSha)
  await update(env,name,'main',baseSha,headSha)
  check(await tip(env,name,'main')===headSha,409,'The merge could not be verified. Refresh main.')
  return headSha
}
export async function createBranch(env,name,branch,fromSha) {
  check(validBranch(branch) && branch.startsWith('review/'),400,'Choose a branch under review/')
  await withRepo(env,name,repo=>commit(repo,fromSha))
  await update(env,name,branch,ZERO,fromSha)
  check(await tip(env,name,branch)===fromSha,409,'The new branch could not be verified')
  return fromSha
}
