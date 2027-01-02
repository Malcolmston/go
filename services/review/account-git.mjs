// Personal repositories are distinct from the hosted catalog and its review refs.
// The account API supplies the authenticated handle and the owner's D1 storage ID.
const ORIGIN='https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'
const MAIN='refs/heads/main'
const ZERO='0'.repeat(40)
const MAX_FILES=100
const MAX_BYTES=32*1024
const utf8=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const pending=new WeakMap()

class GitError extends Error {
  constructor(status,message) {super(message);this.status=status}
}
function check(ok,status,message) {if (!ok) throw new GitError(status,message)}
function validID(id) {return typeof id==='string' && /^[a-f0-9]{40}$/.test(id) && id!==ZERO}
function checkPath(path) {
  const parts=typeof path==='string'?path.split('/'):[]
  check(parts.length && parts.length<=8 && parts.every(name=>
    /^[A-Za-z0-9_][A-Za-z0-9._-]{0,79}$/.test(name) && !name.endsWith('.') &&
    !/^(?:aux|con|nul|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ),400,'Use a relative file path with up to 8 levels and no hidden or reserved names.')
}
async function withRepo(env,name,fn,create=false) {
  check(typeof name==='string' && /^personal-[a-f0-9]{32}$/.test(name),404,'Personal repository not found.')
  let repo
  try {
    const git=env.HOSTED_GIT
    if (create) {
      const created=await git.create(name,{setDefaultBranch:'main',readOnly:false})
      check(created.name===name && created.defaultBranch==='main',502,'Could not provision repository.')
      repo=await git.get(name)
      // The initial credential is never stored or handed to the browser.
      if (created.token) await repo.revokeToken(created.token)
    } else repo=await git.get(name)
    return await fn(repo)
  } catch (err) {
    if (err instanceof GitError) throw err
    if (err?.code==='NOT_FOUND') throw new GitError(404,'Personal repository not found.')
    if (err?.code==='ALREADY_EXISTS') throw new GitError(409,'Repository already exists.')
    if (err?.code==='RATE_LIMITED' || err?.code==='OPS_LIMIT_EXCEEDED')
      throw new GitError(429,'Git is busy. Try again later.')
    throw new GitError(502,'Hosted Git temporarily unavailable.')
  } finally {
    try {repo?.[Symbol.dispose]?.()} catch {}
  }
}
export async function createRepository(env,name) {
  return withRepo(env,name,()=>({name}),true)
}
async function tip(repo) {
  const {refs}=await repo.listRefs({prefix:MAIN,limit:1})
  const ref=refs.find(r=>r.name===MAIN)
  if (!ref) return null
  check(validID(ref.hash),502,'Invalid main branch.')
  return ref.hash
}
export async function headSHA(env,name) {
  return withRepo(env,name,tip)
}

// Reject partial listings. Otherwise rebuilding an ancestor might silently drop
// an unlisted sibling. 100 files at 8 levels fit into one 1000-entry listing.
async function snapshot(repo,sha) {
  const entries=new Map(), files=[]
  if (sha) {
    const page=await repo.readTree({ref:sha,recursive:true,maxDepth:9,limit:1000})
    check(page,404,'Commit not found.')
    check(!page.truncated && !page.cursor && !page.incomplete,503,'Incomplete Git tree. Retry later.')
    for (const entry of page.entries) {
      const {path,name,hash,type,mode,size}=entry
      checkPath(path)
      check(path.split('/').at(-1)===name && !entries.has(path) && validID(hash),
        422,'Invalid file in repository.')
      if (type==='blob' && mode==='100644') {
        check(size==null || size<=MAX_BYTES,413,'Files may contain up to 32 KiB.')
        files.push(path)
      } else check(type==='tree' && /^0?40000$/.test(mode),422,'Only regular text files are supported.')
      entries.set(path,entry)
    }
    for (const path of entries.keys()) {
      const index=path.lastIndexOf('/')
      if (index>=0) check(entries.get(path.slice(0,index))?.type==='tree',503,'Incomplete Git tree. Retry later.')
    }
    check(files.length<=MAX_FILES,422,'A repository can hold up to 100 files.')
  }
  return {entries,files}
}

export async function inspectRepo(env,name,ref=null,path=null) {
  if (ref==='') ref=null
  check(ref===null || validID(ref),400,'Invalid commit ID.')
  if (path!=null) checkPath(path)
  return withRepo(env,name,async repo=>{
    const sha=ref ?? await tip(repo)
    const {files}=await snapshot(repo,sha)
    const result={sha,files:files.sort()}
    if (path!=null) {
      check(files.includes(path),404,'File not found.')
      const file=await repo.readFile({ref:sha,path})
      check(file,404,'File not found.')
      check(file.size<=MAX_BYTES,413,'Files may contain up to 32 KiB.')
      const raw=await file.arrayBuffer()
      try {result.content=decoder.decode(raw)} catch {throw new GitError(422,'Expected a UTF-8 text file.')}
      check(!result.content.includes('\0'),422,'Expected a UTF-8 text file.')
    }
    return result
  })
}

function bytes(...parts) {
  const chunks=parts.map(p=>typeof p==='string'?utf8.encode(p):p)
  const out=new Uint8Array(chunks.reduce((sum,p)=>sum+p.length,0))
  let pos=0
  for (const chunk of chunks) {out.set(chunk,pos);pos+=chunk.length}
  return out
}
// Standard Git object IDs and v2 pack trailer. Account signatures are verified
// independently by the WebAuthn layer before pushCommit receives this object.
async function checksum(data) {
  return new Uint8Array(await crypto.subtle.digest('SHA-1',data))
}
async function makeObject(type,body) {
  const hash=await checksum(bytes(type+' '+body.length+'\0',body))
  const sha=Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')
  return {type,body,sha}
}
function treeEntry({type,name,hash}) {
  const id=Uint8Array.from(hash.match(/../g),pair=>parseInt(pair,16))
  return bytes((type==='tree'?'40000 ':'100644 ')+name+'\0',id)
}
function sortName(entry) {return entry.name+(entry.type==='tree'?'/':'')}

// Rebuild only edited ancestors, from the leaf to the root. Reuse all untouched
// subtree and blob IDs, even when a sibling shares the same name prefix.
async function addFile(snapshot,path,blob) {
  const {files,entries}=snapshot
  check(entries.has(path) || files.length<MAX_FILES,422,'A repository can hold up to 100 files.')
  check(entries.get(path)?.hash!==blob.sha,409,'File content has not changed.')
  const parts=path.split('/')
  const objects=[blob]
  let child=blob
  while (parts.length) {
    const name=parts.pop()
    const prefix=parts.length?parts.join('/')+'/':''
    const children=new Map()
    for (const entry of entries.values()) {
      if (entry.path===prefix+entry.name) children.set(entry.name,entry)
    }
    for (const other of children.keys()) {
      check(other===name || other.toLowerCase()!==name.toLowerCase(),409,'File names differ only in case.')
    }
    const prev=children.get(name)
    check(!prev || prev.type===child.type,409,'File and directory names conflict.')
    children.set(name,{name,type:child.type,hash:child.sha})
    const ordered=[...children.values()].sort((a,b)=>sortName(a)<sortName(b)?-1:1)
    child=await makeObject('tree',bytes(...ordered.map(treeEntry)))
    objects.push(child)
  }
  return objects
}

export async function prepareCommit(env,name,{handle,base=null,path,content,message,timestamp}) {
  if (base==='') base=null
  check(base===null || validID(base),400,'Invalid base commit.')
  checkPath(path)
  check(typeof handle==='string' && /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,38}$/.test(handle),400,'Invalid author.')
  check(Number.isSafeInteger(timestamp) && timestamp>0 && timestamp<=4102444800,400,'Invalid commit time.')
  check(typeof message==='string' && message.trim() && message.length<=256 && !/[\x00-\x1f\x7f]/.test(message) &&
    decoder.decode(utf8.encode(message))===message,400,'Provide a one-line commit message of up to 256 characters.')
  check(typeof content==='string' && !content.includes('\0'),400,'Expected UTF-8 text.')
  const body=utf8.encode(content)
  check(body.length<=MAX_BYTES,413,'Files may contain up to 32 KiB.')
  check(decoder.decode(body)===content,400,'Expected UTF-8 text.')
  return withRepo(env,name,async repo=>{
    check(await tip(repo)===base,409,'Main changed. Refresh before committing.')
    const tree=await snapshot(repo,base)
    const objects=await addFile(tree,path,await makeObject('blob',body))
    const identity=handle+' <'+handle+'@users.noreply.goported.com> '+timestamp+' +0000'
    const commit=await makeObject('commit',bytes(
      'tree '+objects.at(-1).sha+'\n',base?'parent '+base+'\n':'',
      'author '+identity+'\ncommitter '+identity+'\n\n'+message.trim()+'\n'))
    // The only serializable field is the SHA for the account signature. A
    // submit request must recreate the objects from the signed inputs.
    const prepared=Object.freeze({sha:commit.sha})
    pending.set(prepared,{name,base,objects:[commit,...objects]})
    return prepared
  })
}

// Git receive-pack takes a command pkt-line, flush, then a version 2 pack.
// Only full objects are needed (one file, its ancestor trees, one commit).
async function packed({type,body}) {
  const header=[]
  let size=body.length
  let octet=({commit:1,tree:2,blob:3}[type]<<4) | (size&15)
  size>>>=4
  while (size) {
    header.push(octet|128)
    octet=size&127
    size>>>=7
  }
  header.push(octet)
  const stream=new Response(body).body.pipeThrough(new CompressionStream('deflate'))
  return bytes(new Uint8Array(header),new Uint8Array(await new Response(stream).arrayBuffer()))
}
function packet(text) {return (text.length+4).toString(16).padStart(4,'0')+text}
async function requestBody(base,sha,objects) {
  const command=packet((base||ZERO)+' '+sha+' '+MAIN+'\0report-status\n')+'0000'
  const header=new Uint8Array([0,0,0,2,0,0,0,objects.length])
  const pack=bytes('PACK',header,...await Promise.all(objects.map(packed)))
  return bytes(command,pack,await checksum(pack))
}

async function accepted(response) {
  if (response.status!==200 || !response.body) {await response.body?.cancel();return false}
  const reader=response.body.getReader()
  const buffer=new Uint8Array(256)
  let total=0
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      if (total+value.length>buffer.length) return false
      buffer.set(value,total)
      total+=value.length
    }
  } finally {await reader.cancel().catch(()=>{})}
  const report=decoder.decode(buffer.subarray(0,total))
  return ['','\n'].some(end=>report===packet('unpack ok'+end)+packet('ok '+MAIN+end)+'0000')
}

export async function pushCommit(env,name,prepared) {
  const update=pending.get(prepared)
  check(update && update.name===name,400,'Prepare this commit before submitting it.')
  const {base,objects}=update
  const {sha}=prepared
  return withRepo(env,name,async repo=>{
    check(await tip(repo)===base,409,'Main changed. Refresh before committing.')
    const body=await requestBody(base,sha,objects)
    const token=await repo.createToken('write',60)
    try {
      check(token?.plaintext,502,'Git write access unavailable.')
      const result=await fetch(ORIGIN+name+'.git/git-receive-pack',{
        method:'POST',redirect:'manual',signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+token.plaintext,
          'content-type':'application/x-git-receive-pack-request',
          accept:'application/x-git-receive-pack-result','accept-encoding':'identity'},
        body
      })
      check(await accepted(result),409,'Git rejected the update. Refresh main.')
    } finally {
      if (token?.id) {try {await repo.revokeToken(token.id)} catch {}}
    }
    check(await tip(repo)===sha,409,'Could not confirm the commit. Refresh main.')
    return sha
  })
}
