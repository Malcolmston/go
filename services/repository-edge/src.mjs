import publicRepositories from '../../app/api/module-discovery/modules.json' with { type: 'json' }
import { parseCatalog } from '../git-edge/src.mjs'

const HOSTS = new Set(['repository.goported.com','repositry.goported.com'])
const PUBLIC_PROXY = 'https://proxy.golang.org'
const PUBLIC_MODULES = new Map(Object.entries(publicRepositories).map(([name,repo])=>['goported.com/'+name,repo]))
const MAJOR = /^v(?:[2-9]|[1-9]\d+)$/
const MODULE_ROUTE = /^\/(goported\.com\/[a-z0-9][a-z0-9_-]{0,62}(?:\/v[0-9]+)?)\/(?:@v\/(.+)|(@latest))$/
const VERSION_PATH = /^(v[0-9][0-9a-z!+.-]{0,254})\.(info|mod|zip)$/
const VERSION = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(\+incompatible)?$/
const types={info:'application/json',mod:'text/plain; charset=utf-8',zip:'application/zip',list:'text/plain; charset=utf-8',latest:'application/json'}

function response(body,status=200,headers={}) {
  return new Response(body,{status,headers:{'cache-control':'no-store, no-transform','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...headers}})
}
function text(body,status=200,headers={}) {
  return response(body,status,{'content-type':'text/plain; charset=utf-8',...headers})
}
const notFound=()=>text('Not found\n',404)
function json(request,data) {
  return response(request.method==='HEAD'?null:JSON.stringify(data),200,{'content-type':'application/json; charset=utf-8'})
}
function approved(module) {
  if(PUBLIC_MODULES.has(module))return true
  const parts=module.split('/')
  return parts.length===3&&MAJOR.test(parts[2])&&PUBLIC_MODULES.has(parts.slice(0,2).join('/'))
}
function version(module,escaped) {
  const canonical=escaped.replace(/!([a-z])/g,(_,c)=>c.toUpperCase())
  if(canonical.includes('!'))return null
  const match=canonical.match(VERSION)
  if(!match||canonical.length>128||match[4]?.split('.').some(p=>/^0\d+$/.test(p)))return null
  const major=BigInt(match[1]), parts=module.split('/')
  const compatible=parts.length===2?(major<=1n&&!match[5]||major>=2n&&!!match[5]):parts[2]==='v'+major&&!match[5]
  return compatible?canonical:null
}
async function getCatalog(env) {
  const object=await env.ARTIFACTS.get('catalog/v1.json')
  if(!object)return parseCatalog({schemaVersion:1,repositories:[]})
  if(object.size>16*1024*1024)throw Error('Catalog too large')
  return parseCatalog(await object.json())
}
function modules(catalog) {
  const entries=new Map([...PUBLIC_MODULES].map(([path,repository])=>[path,{path,source:'public-go-proxy',repository}]))
  for(const path of catalog.modules.keys())entries.set(path,{path,source:'published-r2'})
  return [...entries.values()].sort((a,b)=>a.path.localeCompare(b.path))
}
async function stored(request,env,key,type,immutable) {
  const obj=await env.ARTIFACTS.get(key)
  if(!obj)return notFound()
  const headers={'content-type':type,'content-length':String(obj.size),'x-goported-source':'published-r2','cache-control':immutable?'public, max-age=31536000, immutable, no-transform':'public, max-age=60, no-transform'}
  if(obj.httpEtag)headers.etag=obj.httpEtag
  if(request.headers.get('if-none-match')===headers.etag){
    await obj.body?.cancel?.();delete headers['content-length'];return response(null,304,headers)
  }
  if(request.method==='HEAD'){await obj.body?.cancel?.();return response(null,200,headers)}
  return response(obj.body,200,headers)
}
async function upstream(request,path,type,immutable) {
  // Exact known GoPorted modules only, using the official public proxy.
  // No user-selected destinations, credentials, or mutations.
  const r=await fetch(PUBLIC_PROXY+path,{method:'GET',redirect:'follow',headers:{'accept-encoding':'identity'}})
  if(r.status!==200){
    await r.body?.cancel?.()
    if(r.status===404||r.status===410)return notFound()
    if(r.status===429)return text('Upstream temporarily rate limited\n',429,{'retry-after':r.headers.get('retry-after')||'60'})
    return text('Upstream module registry unavailable\n',502)
  }
  const headers={'content-type':type,'x-goported-source':'public-go-proxy','cache-control':immutable?'public, max-age=31536000, immutable, no-transform':'public, max-age=60, no-transform'}
  if(request.method==='HEAD'){await r.body?.cancel?.();return response(null,200,headers)}
  return response(r.body,200,headers)
}
export default {
  async fetch(request,env){
    const url=new URL(request.url)
    if(!HOSTS.has(url.hostname))return notFound()
    if(!['GET','HEAD'].includes(request.method))return text('Method not allowed\n',405,{allow:'GET, HEAD'})
    const path=url.pathname.replace(/%21/gi,'!').replace(/%2b/gi,'+')
    if(url.search||path.includes('%')||path.includes('//')||path.length>512)return notFound()
    const ip=request.headers.get('cf-connecting-ip')
    if(!ip||ip.length>45||!(/^[0-9a-fA-F:.]+$/.test(ip))||!env.RATE_LIMITER?.limit)return text('Repository temporarily unavailable\n',503)
    try{
      const limit=await env.RATE_LIMITER.limit({key:ip})
      if(limit?.success!==true)return limit?.success===false?text('Too many requests\n',429,{'retry-after':'60'}):text('Repository temporarily unavailable\n',503)
      if(path==='/')return json(request,{service:'GoPorted Go module repository',proxy:'https://repository.goported.com',readOnly:true,modules:'/v1/modules',git:'https://git.goported.com'})
      const c=await getCatalog(env)
      if(path==='/health')return json(request,{status:'ok',service:'goported-repository',modules:modules(c).length,published:c.modules.size})
      if(path==='/v1/modules')return json(request,{modules:modules(c)})
      const match=path.match(MODULE_ROUTE)
      if(!match)return notFound()
      const module=match[1], releases=c.modules.get(module)
      if(!releases&&!approved(module))return notFound()
      if(match[3]){
        if(!releases)return await upstream(request,path,types.latest,false)
        const latest=[...releases].reverse().find(v=>!v.pre.length)??releases.at(-1)
        return latest?await stored(request,env,'modules/'+module+'/'+latest.text+'/release.info',types.info,false):notFound()
      }
      if(match[2]==='list')return releases?text(request.method==='HEAD'?null:releases.map(v=>v.text+'\n').join(''),200):await upstream(request,path,types.list,false)
      const file=match[2].match(VERSION_PATH), canonical=file&&version(module,file[1])
      if(!canonical)return notFound()
      if(releases){
        if(!releases.some(v=>v.text===canonical))return notFound()
        return await stored(request,env,'modules/'+module+'/'+canonical+'/release.'+file[2],types[file[2]],true)
      }
      // Canonical bytes are delivered from the upstream Go mirror; Go's own
      // checksum database independently authenticates module files.
      return await upstream(request,path,types[file[2]],true)
    }catch{return text('Repository temporarily unavailable\n',503)}
  }
}
