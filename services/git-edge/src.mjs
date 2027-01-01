import { browseGit } from './browser.mjs'
import hostedRepos from './hosted-repos.json' with { type: 'json' }
import publishedRepositories from '../../app/api/module-discovery/modules.json' with { type: 'json' }

const GIT_HOST = 'git.goported.com'
const REGISTRY_HOST = 'registry.goported.com'
const REPOSITORY_HOSTS = new Set([REGISTRY_HOST, 'repository.goported.com', 'repositry.goported.com'])
const PUBLIC_GO_PROXY = 'https://proxy.golang.org'
const PUBLIC_MODULES = new Map(Object.entries(publishedRepositories).map(([name, repository]) => [`goported.com/${name}`, repository]))
const CATALOG_KEY = 'catalog/v1.json'
const REPO_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/
const SNAPSHOT_RE = /^[0-9a-f]{64}$/
const VERSION_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
const MAJOR_RE = /^v(?:[2-9]|[1-9]\d+)$/
const GIT_FILE_RE = /^(?:HEAD|info\/refs|objects\/info\/packs|objects\/[0-9a-f]{2}\/[0-9a-f]{38}|objects\/pack\/pack-[0-9a-f]{40}\.(?:idx|pack))$/
const MODULE_FILE_RE = /^(v[0-9][0-9a-z!.-]{0,254})\.(info|mod|zip)$/

function response(body, status = 200, headers = {}) {
  return new Response(body, {
    status, headers: {
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store, no-transform',
      'referrer-policy': 'no-referrer',
      ...headers
    }
  })
}
function json(data, status = 200) {
  return response(JSON.stringify(data), status, { 'content-type': 'application/json; charset=utf-8' })
}
function notFound() { return response('Not found\n', 404, { 'content-type': 'text/plain; charset=utf-8' }) }
function parseVersion(v) {
  if (typeof v !== 'string' || v.length > 128) return null
  const m = v.match(VERSION_RE)
  if (!m) return null
  const pre = m[4]?.split('.') ?? []
  if (pre.some(p => /^0\d+$/.test(p))) return null
  return { text:v, numbers:m.slice(1,4).map(BigInt), pre }
}
function parseEscapedVersion(escaped) {
  if(typeof escaped!=='string'||escaped.length>256)return null
  let canonical=''
  for(let i=0;i<escaped.length;i++){
    const c=escaped[i]
    if(c==='!'){
      const next=escaped[++i]
      if(!next||!/^[a-z]$/.test(next))return null
      canonical+=next.toUpperCase()
    }else{
      if(!/^[a-z0-9.-]$/.test(c))return null
      canonical+=c
    }
  }
  // Only canonical, semantically valid versions become R2 storage keys.
  return parseVersion(canonical)
}
function compareVersions(a,b) {
  for (let i=0;i<3;i++) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] < b.numbers[i] ? -1 : 1
  if (!a.pre.length && b.pre.length) return 1
  if (a.pre.length && !b.pre.length) return -1
  for(let i=0;i<Math.min(a.pre.length,b.pre.length);i++) {
    const x=a.pre[i], y=b.pre[i]
    if(x===y) continue
    const n=/^\d+$/.test(x), m=/^\d+$/.test(y)
    if(n&&m) return BigInt(x)<BigInt(y)?-1:1
    if(n!==m) return n?-1:1
    return x<y?-1:1
  }
  return a.pre.length-b.pre.length
}
const modulePath = name => `goported.com/${name}`
function majorMatches(module, v) {
  const parts = module.split('/')
  return parts.length === 2 ? v.numbers[0] <= 1n : parts[2] === `v${v.numbers[0]}`
}

// An operator-owned private manifest is the sole publication/visibility authority.
// No request can create a key, infer a repo from arbitrary paths, or publish files.
export function parseCatalog(raw) {
  if (!raw || raw.schemaVersion !== 1 || !Array.isArray(raw.repositories) || raw.repositories.length > 5000) throw Error('Invalid catalog')
  const repositories = new Map(), modules = new Map()
  for(const entry of raw.repositories) {
    const { name, description = '', snapshot, files, majorPaths = [], releases = {} } = entry
    if(typeof name!=='string'||!REPO_RE.test(name)||repositories.has(name)) throw Error('Invalid repository')
    if(typeof description!=='string'||description.length>1024||typeof snapshot!=='string'||!SNAPSHOT_RE.test(snapshot)) throw Error('Invalid snapshot metadata')
    if(!Array.isArray(files)||files.length>100000||files.some(f=>typeof f!=='string'||!GIT_FILE_RE.test(f))) throw Error('Invalid Git file allowlist')
    const allowlist = new Set(files)
    if(allowlist.size!==files.length||!allowlist.has('HEAD')||!allowlist.has('info/refs')) throw Error('Incomplete snapshot')
    if(!Array.isArray(majorPaths)||new Set(majorPaths).size!==majorPaths.length||majorPaths.some(v=>typeof v!=='string'||!MAJOR_RE.test(v))) throw Error('Invalid major path')
    if(!releases||Array.isArray(releases)||typeof releases!=='object') throw Error('Invalid release index')
    const owned = [modulePath(name), ...majorPaths.map(v=>`${modulePath(name)}/${v}`)]
    if(Object.keys(releases).some(m=>!owned.includes(m))) throw Error('Invalid release module')
    for(const m of owned) {
      const releaseVersions = releases[m] ?? []
      if(!Array.isArray(releaseVersions)||releaseVersions.length>100000||new Set(releaseVersions).size!==releaseVersions.length) throw Error('Invalid release versions')
      const versions=releaseVersions.map(parseVersion)
      if(versions.some(v=>!v||!majorMatches(m,v))) throw Error('Invalid release tag')
      modules.set(m,versions.sort(compareVersions))
    }
    const metadata = {name,description,module:modulePath(name),modules:owned,gitUrl:`https://${GIT_HOST}/${name}.git`}
    repositories.set(name,{metadata,snapshot,allowlist})
  }
  return {repositories,modules}
}
async function catalog(env) {
  const object=await env.ARTIFACTS.get(CATALOG_KEY)
  // A missing catalog is an uninitialized empty registry, not permission to serve keys.
  if (!object) return {...parseCatalog({schemaVersion:1,repositories:[]}), catalogState:"empty"}
  if (object.size > 16*1024*1024) throw Error('Catalog too large')
  return {...parseCatalog(await object.json()), catalogState:"ready"}
}
// Independently promoted module releases do not replace the legacy snapshot
// catalog or disable existing public-proxy history. Only the CAS index makes
// a version visible; its receipt and content are write-once R2 objects.
const PROMOTION_INDEX = 'release-index/v1/catalog.json'
const RELEASE_PREFIX = 'release-content/v1/'
const MODULE_PATH_RE = /^goported\.com\/[a-z0-9][a-z0-9_-]{0,62}(?:\/v[0-9]+)?$/
const HASH_RE = /^[0-9a-f]{64}$/
const MAX_RELEASE_BYTES = 500*1024*1024
async function promotedModules(env) {
  const obj = await env.ARTIFACTS.get(PROMOTION_INDEX)
  if (!obj) return new Map()
  if (obj.size > 16*1024*1024) throw Error('Release index too large')
  const raw = await obj.json()
  if (raw?.schemaVersion !== 1 || !raw.modules || typeof raw.modules !== 'object' || Array.isArray(raw.modules) || Object.keys(raw.modules).length > 5000) throw Error('Invalid release index')
  const result = new Map()
  for (const [module, versions] of Object.entries(raw.modules)) {
    if (!MODULE_PATH_RE.test(module) || !Array.isArray(versions) || versions.length > 100000 || new Set(versions).size !== versions.length) throw Error('Invalid module index')
    const parsed = versions.map(parseVersion)
    if (parsed.some(v=>!v||!majorMatches(module,v))) throw Error('Invalid indexed version')
    result.set(module,parsed.sort(compareVersions))
  }
  return result
}
async function servePromoted(request, env, module, version, ext) {
  const obj = await env.ARTIFACTS.get(RELEASE_PREFIX+'receipts/'+module+'/'+version+'.json')
  if (!obj || obj.size > 65536) throw Error('Missing release receipt')
  const r = await obj.json()
  if (r?.schemaVersion!==1 || r.module!==module || r.version!==version || !/^[0-9a-f]{40}$/.test(r.commit) || !/^h1:[A-Za-z0-9+/]{43}=$/.test(r.sum) || !/^h1:[A-Za-z0-9+/]{43}=$/.test(r.goModSum)) throw Error('Invalid release receipt')
  const f=r.files?.[ext]
  if (!f || !HASH_RE.test(f.sha256) || !Number.isSafeInteger(f.size) || f.size<1 || f.size>MAX_RELEASE_BYTES) throw Error('Invalid release object')
  const key=RELEASE_PREFIX+'blobs/'+f.sha256
  const types={info:'application/json',mod:'text/plain; charset=utf-8',zip:'application/zip'}
  const response=await serveObject(request,env,key,types[ext],true,f.size)
  response.headers.set('x-goported-source','published-r2')
  return response
}
async function publicVersionList(module) {
  if (!approvedPublicModule(module)) return []
  const upstream=await fetch(PUBLIC_GO_PROXY+'/'+module+'/@v/list',{method:'GET',redirect:'error',headers:{'accept-encoding':'identity'}})
  if (upstream.status===404||upstream.status===410) { await upstream.body?.cancel(); return [] }
  if (!upstream.ok) { await upstream.body?.cancel(); throw Error('Public version list unavailable') }
  const text=await upstream.text()
  if (text.length>4*1024*1024) throw Error('Public version list too large')
  const versions=text.split(/\r?\n/).filter(Boolean)
  if (versions.some(v=>!parseVersion(v)||!majorMatches(module,parseVersion(v)))) throw Error('Invalid public version list')
  return versions.map(parseVersion)
}
async function serveObject(request, env, key, contentType, immutable, expectedSize) {
  const object=await env.ARTIFACTS.get(key)
  if (expectedSize!==undefined&&(!object||object.size!==expectedSize)) { await object?.body?.cancel(); throw Error('Missing or invalid release content') }
  if (!object) return notFound()
  const headers={
    'content-type':contentType,
    'content-length':String(object.size),
    'cache-control':immutable?'public, max-age=31536000, immutable, no-transform':'no-store, no-transform'
  }
  if(object.httpEtag) headers.etag=object.httpEtag
  if(request.headers.get('if-none-match')===headers.etag) {
    if(object.body?.cancel) await object.body.cancel()
    delete headers['content-length']
    return response(null,304,headers)
  }
  if(request.method==='HEAD'){
    if(object.body?.cancel) await object.body.cancel()
    return response(null,200,headers)
  }
  // Git's dumb-HTTP clients depend on exact on-wire bytes, particularly the
  // small refs/pack index metadata. Buffer small R2 objects to provide a
  // fixed-length body and prohibit intermediary compression/transformation.
  const body=object.size<=64*1024&&typeof object.arrayBuffer==='function'
    ?await object.arrayBuffer():object.body
  return response(body,200,headers)
}
function gitType(file) {
  if (file === 'HEAD' || file === 'info/refs' || file === 'objects/info/packs') return 'text/plain; charset=utf-8'
  if(file.endsWith('.pack')) return 'application/x-git-packed-objects'
  if(file.endsWith('.idx')) return 'application/x-git-packed-objects-toc'
  return 'application/x-git-loose-object'
}
function publicRepos(c) {
  return [...c.repositories.values()].map(r=>r.metadata).sort((a,b)=>a.name.localeCompare(b.name))
}
function publicModules(c, promoted = new Map()) {
  const modules = new Map([...PUBLIC_MODULES].map(([path, repository]) =>
    [path, {path, source: 'public-go-proxy', repository}]))
  for (const path of c.modules.keys()) modules.set(path, {path, source: 'published-r2'})
  for (const path of promoted.keys()) modules.set(path, {path, source: 'published-r2', historicalSource: approvedPublicModule(path) ? 'public-go-proxy' : undefined})
  return [...modules.values()].sort((a,b)=>a.path.localeCompare(b.path))
}

function approvedPublicModule(module) {
  if (PUBLIC_MODULES.has(module)) return true
  const parts = module.split('/')
  return parts.length === 3 && MAJOR_RE.test(parts[2]) && PUBLIC_MODULES.has(parts.slice(0,2).join('/'))
}

// Only forward a fixed, known GoPorted module and an exact GOPROXY request.
// No request headers, credentials, arbitrary destinations or writes are forwarded.
async function publicProxy(request, path, file) {
  const upstream = await fetch(PUBLIC_GO_PROXY + path, {
    method: 'GET', redirect: 'follow', headers: {'accept-encoding':'identity'}
  })
  if(upstream.status !== 200) {
    if(upstream.body) await upstream.body.cancel()
    if(upstream.status === 404 || upstream.status === 410) return notFound()
    if(upstream.status === 429) return response('Upstream temporarily rate limited\n',429,{'retry-after':upstream.headers.get('retry-after')||'60','content-type':'text/plain; charset=utf-8'})
    return response('Upstream module registry unavailable\n',502,{'content-type':'text/plain; charset=utf-8'})
  }
  const types={info:'application/json',mod:'text/plain; charset=utf-8',zip:'application/zip',list:'text/plain; charset=utf-8',latest:'application/json'}
  const type=types[file]
  const headers={'content-type':type, 'cache-control':file==='list'||file==='latest'?'public, max-age=60, no-transform':'public, max-age=31536000, immutable, no-transform', 'x-goported-source':'public-go-proxy'}
  // Use a streaming response. The Go client independently verifies mod and zip
  // hashes with its normal checksum database; this service does not rewrite bytes.
  if(request.method==='HEAD') {
    if(upstream.body) await upstream.body.cancel()
    return response(null,200,headers)
  }
  return response(upstream.body,200,headers)
}

function stripHead(request,res) {
  if(request.method!=='HEAD') return res
  return new Response(null,{status:res.status,headers:res.headers})
}
function escapeHTML(s) {
  return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}

// Only repositories explicitly reviewed for public publication can be served.
const HOSTED = new Set(hostedRepos)
const BACKEND = 'https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'
export function hostedRoute(request, url) {
  if (url.hostname !== GIT_HOST) return null
  const m = url.pathname.match(/^\/([a-z0-9][a-z0-9_-]{0,62})\.git\/(info\/refs|git-upload-pack|git-receive-pack)$/)
  if (!m || !HOSTED.has(m[1])) return null
  const service = m[2] === 'info/refs' ? url.searchParams.get('service') : m[2]
  if (!['git-upload-pack','git-receive-pack'].includes(service)) return null
  if (m[2] === 'info/refs' ? request.method !== 'GET' || [...url.searchParams].length !== 1 : request.method !== 'POST' || url.search) return null
  return { name:m[1], path:m[2], service }
}
export async function proxyHosted(request, env, route, fetcher=fetch) {
  const headers = new Headers({'accept-encoding':'identity'})
  // The public origin is read-only for every caller, regardless of headers.
  // Maintainers publish through the private Cloudflare control plane only.
  if (route.service === 'git-receive-pack')
    return response('Protected repository: direct pushes are disabled. See https://git.goported.com/contribute.\n',403)
  for (const name of ['content-type','content-encoding','git-protocol','accept']) {
    const value=request.headers.get(name)
    if(value) headers.set(name,value)
  }
  const repo=await env.HOSTED_GIT.get(route.name)
  try {
    const token=await repo.createToken('read',60)
    headers.set('authorization','Bearer '+token.plaintext)
  } finally { try {repo?.[Symbol.dispose]?.()} catch{} }
  const query=route.path==='info/refs'?'?service='+route.service:''
  const options={method:request.method, headers, redirect:'manual'}
  if(request.method==='POST') {
    // Upload-pack negotiation needs fixed-length bytes for the Git backend.
    // Bound the read request; receive-pack is always rejected above.
    if(route.service==='git-upload-pack') {
      const reader=request.body?.getReader()
      const chunks=[]; let length=0
      if(reader) {
        for(;;) {
          const {done,value}=await reader.read()
          if(done) break
          length+=value.byteLength
          if(length>4*1024*1024) { await reader.cancel(); return response('Git request too large\n',413) }
          chunks.push(value)
        }
      }
      const bytes=new Uint8Array(length); let offset=0
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
      options.body=bytes
    }
  }
  const upstream=await fetcher(BACKEND+route.name+'.git/'+route.path+query,options)
  if(upstream.status>=500) return response('Git backend unavailable ('+upstream.status+')\n',502)
  if(upstream.status>=300 && upstream.status<400) return response('Git backend unavailable\n',502)
  const out={}
  for(const name of ['content-type','www-authenticate','retry-after']) {
    const value=upstream.headers.get(name)
    if(value) out[name]=value
  }
  return response(upstream.body,upstream.status,out)
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url)
    const {hostname} = url
    const registryHost = REPOSITORY_HOSTS.has(hostname)
    if(hostname!==GIT_HOST&&!registryHost) return notFound()
    const hosted=hostedRoute(request,url)
    if(!hosted&&request.method!=='GET'&&request.method!=='HEAD') {
      return response('Method not allowed\n',405,{'allow':'GET, HEAD'})
    }
    // Go's HTTP client percent-encodes the literal '!' in escaped version
    // filenames. Decode only that character; every other percent escape stays
    // rejected so encoded slashes, dot-segments and double escapes cannot route.
    const path=url.pathname.replace(/%21/gi,'!')
    if(path.includes('%')||path.includes('//')||path.length>512) return notFound()
    try {
      // Cloudflare supplies CF-Connecting-IP. Never accept a caller-selected X-Forwarded-For key.
      const ip=request.headers.get('cf-connecting-ip')
      const limiter=hosted?env.HOSTED_RATE_LIMITER:env.RATE_LIMITER
      if(!ip||ip.length>45||!(/^[0-9a-fA-F:.]+$/.test(ip))||!limiter?.limit)
        return response('Registry temporarily unavailable\n',503)
      const limit=await limiter.limit({key:ip})
      if(limit?.success!==true) return limit?.success===false
        ?response('Too many requests\n',429,{'retry-after':'60'})
        :response('Registry temporarily unavailable\n',503)
      if(hosted) return await proxyHosted(request,env,hosted)
      const browser=await browseGit(request,url,env,HOSTED)
      if(browser) return stripHead(request,browser)
      const c=await catalog(env)
      const promoted=registryHost||path.startsWith('/go/')?await promotedModules(env):new Map()
      const hostedMetadata=env.HOSTED_GIT&&hostname===GIT_HOST ? hostedRepos.map(name=>({name,gitUrl:'https://'+GIT_HOST+'/'+name+'.git',source:'hosted-git'})) : []
      const gitRepos=[...publicRepos(c),...hostedMetadata.filter(r=>!c.repositories.has(r.name))].sort((a,b)=>a.name.localeCompare(b.name))
      if(path==='/health') return stripHead(request,json({status:'ok',service:hostname===GIT_HOST?'goported-git':'goported-registry',readOnly:true,catalog:c.catalogState,repositories:gitRepos.length,...(registryHost?{modules:publicModules(c,promoted).length,releaseIndexVersion:1}:{})}))
      if(path==='/') return stripHead(request,json(registryHost
        ?{service:'GoPorted Go module registry',proxy:`https://${hostname}`,readOnly:true,repositories:'/v1/repositories',modules:'/v1/modules'}
        :{service:'GoPorted Git',readOnly:true,protocol:hostedMetadata.length?'Git smart HTTP + snapshot fallback':'Git dumb HTTP',repositories:'/v1/repositories',registry:`https://${REGISTRY_HOST}`}))
      if(registryHost&&path==='/v1/modules')return stripHead(request,json({modules:publicModules(c,promoted)}))
      if(path==='/v1/repositories')return stripHead(request,json({repositories:gitRepos}))
      if(path.startsWith('/v1/repositories/')) {
        const r=c.repositories.get(path.slice('/v1/repositories/'.length))
        const hostedRepo=hostedMetadata.find(x=>x.name===path.slice('/v1/repositories/'.length))
        return r?stripHead(request,json(r.metadata)):hostedRepo?stripHead(request,json(hostedRepo)):notFound()
      }
      if(hostname===GIT_HOST) {
        const match=path.match(/^\/([a-z0-9][a-z0-9_-]{0,62})\.git\/(.+)$/)
        if(match){
          const r=c.repositories.get(match[1]), file=match[2]
          if(!r||!r.allowlist.has(file))return notFound()
          // Git first tries smart HTTP; plain info/refs makes Git correctly fall back to dumb HTTP.
          if(file==='info/refs') {
            const query=[...url.searchParams]
            if(query.length && (query.length!==1||query[0][0]!=='service'||query[0][1]!=='git-upload-pack'))return notFound()
          } else if(url.search) return notFound()
          return await serveObject(request,env,`git/${match[1]}/${r.snapshot}/${file}`,gitType(file),file.startsWith('objects/')&&file!=='objects/info/packs')
        }
        if(url.searchParams.get('go-get')==='1') {
          const parts=path.slice(1).replace(/\/$/,'').split('/')
          const r=c.repositories.get(parts[0])
          if(!r||parts.some(p=>!p||p==='.'||p==='..'||!/^[A-Za-z0-9_.-]+$/.test(p)))return notFound()
          const m=escapeHTML(r.metadata.module), git=escapeHTML(r.metadata.gitUrl)
          return stripHead(request,response(`<!doctype html><html><head><meta name="go-import" content="${m} git ${git}"><title>${m}</title></head><body><a href="${git}">${m}</a></body></html>`,200,{'content-type':'text/html; charset=utf-8'}))
        }
      }
      // Standard GOPROXY endpoints. Also expose /go on Git host for the native-service contract.
      const proxyPath=hostname===GIT_HOST&&path.startsWith('/go/')?path.slice(3):registryHost?path:null
      if(proxyPath!==null && !url.search){
        const match=proxyPath.match(/^\/(goported\.com\/[a-z0-9][a-z0-9_-]{0,62}(?:\/v[0-9]+)?)\/(?:@v\/(.+)|(@latest))$/)
        if(!match) return notFound()
        const module=match[1], versions=c.modules.get(module)
        const newer=promoted.get(module)
        if(newer?.length) {
          const file=match[2]?.match(MODULE_FILE_RE)
          const requested=file?parseEscapedVersion(file[1]):null
          const owned = v=>newer.some(x=>x.text===v)
          if(requested&&owned(requested.text)) return await servePromoted(request,env,module,requested.text,file[2])
          if(match[3]||match[2]==='list') {
            const union=new Map([...await publicVersionList(module),...(versions??[]),...newer].map(v=>[v.text,v]))
            const sorted=[...union.values()].sort(compareVersions)
            if(match[2]==='list') return stripHead(request,response(sorted.map(v=>v.text+'\n').join(''),200,{'content-type':'text/plain; charset=utf-8'}))
            const latest=[...sorted].reverse().find(v=>!v.pre.length)??sorted.at(-1)
            if(owned(latest.text)) return await servePromoted(request,env,module,latest.text,'info')
            if(versions?.some(v=>v.text===latest.text)) return await serveObject(request,env,'modules/'+module+'/'+latest.text+'/release.info','application/json',false)
            const escaped=latest.text.replace(/[A-Z]/g,c=>'!'+c.toLowerCase())
            return await publicProxy(request,'/'+module+'/@v/'+escaped+'.info','info')
          }
          // Historical public versions remain downloadable even when a newly
          // promoted first-party release exists for this module.
          if(requested&&majorMatches(module,requested)&&approvedPublicModule(module)&&!versions?.some(v=>v.text===requested.text)) return await publicProxy(request,proxyPath,file[2])
        }
        if(!versions) {
          if(!approvedPublicModule(module)) return notFound()
          if(match[3]) return await publicProxy(request,proxyPath,'latest')
          if(match[2]==='list') return await publicProxy(request,proxyPath,'list')
          const forwardedFile=match[2].match(MODULE_FILE_RE)
          const requestedVersion=forwardedFile?parseEscapedVersion(forwardedFile[1]):null
          if(!requestedVersion||!majorMatches(module,requestedVersion)) return notFound()
          return await publicProxy(request,proxyPath,forwardedFile[2])
        }
        if(match[3]) {
          const latest=[...versions].reverse().find(v=>!v.pre.length)??versions.at(-1)
          return latest?await serveObject(request,env,`modules/${module}/${latest.text}/release.info`,'application/json',false):notFound()
        }
        if(match[2]==='list') return stripHead(request,response(versions.map(v=>v.text+'\n').join(''),200,{'content-type':'text/plain; charset=utf-8'}))
        const file=match[2].match(MODULE_FILE_RE)
        const requested=file?parseEscapedVersion(file[1]):null
        if(!requested||!versions.some(v=>v.text===requested.text))return notFound()
        const extension=file[2], types={info:'application/json',mod:'text/plain; charset=utf-8',zip:'application/zip'}
        return await serveObject(request,env,`modules/${module}/${requested.text}/release.${extension}`,types[extension],true)
      }
      return notFound()
    } catch {
      return response('Registry temporarily unavailable\n',503)
    }
  }
}
