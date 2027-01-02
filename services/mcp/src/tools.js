import { MCPError, invalid, isObject, has, readLimited } from './protocol.js';

const WEBSITE = 'https://goported.com';
const API = 'https://api.goported.com';
const GIT = 'https://git.goported.com';
const REGISTRY = 'https://registry.goported.com';
const MAX_UPSTREAM = 1024 * 1024;
const kinds = ['packages','versions','patches','fixes'];
const string = maxLength => ({ type: 'string', minLength: 1, maxLength });
const integer = (maximum,minimum=1) => ({ type: 'integer', minimum, maximum });
const enumeration = values => ({type:'string',enum:values});
const url = { ...string(2048), format: 'uri' };
const schema = (properties,required=[]) => ({type:'object',properties,required,additionalProperties:false});
const path = string(512), query = string(300), title = string(160), summary = string(2000), version = {...string(100), pattern:'^[A-Za-z0-9][A-Za-z0-9._+-]*$'};
const kindSchema = enumeration(kinds);
const tools = [];
const handlers = new Map();
const readOnlyAnnotations = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
function register(name,description,inputSchema,handler,{write=false,auth=false}={}) {
  tools.push({name,description,inputSchema,annotations:write ? { readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false } : readOnlyAnnotations});
  handlers.set(name, {handler,inputSchema,auth,write});
}
function validate(value,shape,field='arguments') {
  if (shape.type==='object') {
    if (!isObject(value)) throw invalid(`${field} must be an object`);
    for (const key of Object.keys(value)) if (!has(shape.properties,key)) throw invalid(`Unknown field ${field}.${key}`);
    for (const key of shape.required) if (!has(value,key)) throw invalid(`Missing field ${field}.${key}`);
    for(const [k,v] of Object.entries(value)) validate(v,shape.properties[k],`${field}.${k}`);
    return;
  }
  if (shape.type==='string') {
    if (typeof value!=='string' || (shape.minLength && value.trim().length < shape.minLength) || (shape.maxLength && value.length > shape.maxLength) || (shape.enum && !shape.enum.includes(value))) throw invalid(`Invalid value for ${field}`);
    if (shape.pattern && !new RegExp(shape.pattern).test(value)) throw invalid(`Invalid format for ${field}`);
    if (shape.format==='uri') {
      try { const uri=new URL(value); if(uri.protocol!=='https:'||uri.username||uri.password||!uri.hostname.includes('.')) throw new Error(); } catch { throw invalid(`${field} must be an HTTPS URL`); }
    }
    return;
  }
  if (shape.type==='integer') {
    if (!Number.isSafeInteger(value)||value<shape.minimum||value>shape.maximum) throw invalid(`Invalid integer for ${field}`);
    return;
  }
  if (shape.type==='array') {
    if (!Array.isArray(value) || value.length > shape.maxItems) throw invalid(`Invalid array for ${field}`);
    value.forEach((v,i)=>validate(v,shape.items,`${field}[${i}]`));
  }
}
export class ToolError extends Error {}
const toolError = message => new ToolError(message);
function authError(status, message){return new MCPError(-32001,message,status,undefined,status===401?{'WWW-Authenticate':'Bearer realm="GoPorted MCP"'}:undefined);}
function safeStatus(response) {
  if (response.status===404) return 'The requested record was not found.';
  if (response.status===429) return 'GoPorted is rate-limiting this operation. Try again later.';
  if (response.status===400 || response.status===409 || response.status===422) return 'GoPorted rejected the supplied fields or the request conflicts with an existing record.';
  return 'GoPorted could not complete this operation. Try again later.';
}
async function decodeResponse(response,format) {
  if (response.status===401) throw authError(401,'GoPorted authorization is required.');
  if (response.status===403) throw authError(403,'The token is not permitted to perform this operation.');
  if (!response.ok) throw toolError(safeStatus(response));
  let text;
  try {
    if(Number(response.headers.get('Content-Length')) > MAX_UPSTREAM) { await response.body?.cancel(); throw toolError('GoPorted returned oversized data. Use a narrower query.'); }
    text=await readLimited(response.body,MAX_UPSTREAM); return format==='text'?text:JSON.parse(text);
  } catch(err) {
    if(err instanceof ToolError) throw err;
    throw toolError(err instanceof MCPError && err.status===413?'GoPorted returned oversized data. Use a narrower query.':'GoPorted returned malformed data.');
  }
}
async function fetchUpstream(target,route,{method='GET',body,token,binding,format='json'}={}) {
  const headers = new Headers({Accept:format==='text'?'text/plain':'application/json'});
  if(body!==undefined) headers.set('Content-Type','application/json');
  if(token) headers.set('Authorization',token);
  const request=new Request(new URL(route,target),{method,headers,body:body!==undefined?JSON.stringify(body):undefined,redirect:'manual',signal:AbortSignal.timeout(10000)});
  try {
    const response=await (binding ? binding.fetch(request) : fetch(request));
    return await decodeResponse(response,format);
  } catch(err) {
    if (err instanceof ToolError || err instanceof MCPError) throw err;
    throw toolError('GoPorted is temporarily unavailable.');
  }
}
const webJSON = (route,opts)=>fetchUpstream(WEBSITE,route,opts);
function apiJSON(env,route,opts) {
  if (!env.API || typeof env.API.fetch!=='function') throw toolError('The contribution service is not configured.');
  return fetchUpstream(API,route,{...opts,binding:env.API});
}
async function authorize(env,request,scope) {
  const token=request.headers.get('Authorization');
  if(!token || !/^Bearer gptd_[A-Za-z0-9_-]{43}$/i.test(token)) throw authError(401,'A GoPorted bearer token is required for contributions.');
  const principal=await apiJSON(env,'/v1/auth/me',{token});
  if(!isObject(principal)||typeof principal.id!=='string'||!Array.isArray(principal.scopes)) throw authError(401,'Invalid GoPorted principal.');
  if(!principal.scopes.includes(scope)) throw authError(403,'The token lacks the required contribution scope.');
  return {token,principal};
}
function routeSearch(route,values){const params = new URLSearchParams(); for(const [k,v] of Object.entries(values))if(v!==undefined)params.set(k,String(v));return `${route}${params.size?'?'+params:''}`;}
async function graphql(query,variables={}) {
  const result=await webJSON('/api/graphql',{method:'POST',body:{query,variables}});
  if(!isObject(result)||result.errors?.length||!isObject(result.data))throw toolError('GoPorted catalog query was unsuccessful.');
  return result.data;
}
const libraryQuery='query Libraries { libraries { id name packageCount symbolCount parityAfter } }';
const packageQuery='query Packages($library: String, $search: String, $first: Int) { packages(library: $library, search: $search, first: $first) { id importPath name library synopsis symbolCount } }';
const packageDetail='query Package($id: ID!) { package(id: $id) { id importPath name library synopsis symbolCount imports { id importPath name library } importedBy { id importPath } related { to { id importPath } kind weight } } }';
export async function catalog(){return graphql(libraryQuery);}

register('list_libraries','List the public GoPorted libraries with package, symbol, and parity metadata.',schema({}),async()=>catalog());
register('search_documentation','Search public GoPorted package and symbol documentation, signatures and references.',schema({query,library:string(120),limit:integer(30)},['query']),async({query,library,limit})=>webJSON(routeSearch('/api/search',{q:query,library,first:limit??20})));
register('search_packages','Find packages by name or import path. Returns package IDs for the dependency tool.',schema({query,library:string(120),limit:integer(30)},['query']),async({query,library,limit})=>graphql(packageQuery,{library,search:query,first:limit??20}));
register('get_package','Read public documentation summary, imports, reverse imports and related-package metadata by returned package ID.',schema({id:path},['id']),async({id})=>graphql(packageDetail,{id}));
register('list_versions','Read published GoPorted repository version metadata; results depend on registry coverage.',schema({repository:string(200)},['repository']),async({repository})=>webJSON(routeSearch('/api/versions',{repo:repository})));
register('site_status','Read the public catalog health and index coverage.',schema({}),()=>webJSON('/api/health'));

// Only project published aggregate quality values. The detailed test corpus,
// source examples and live runner execution endpoints are never exposed here.
const libraryId={...string(64),pattern:'^[a-z0-9][a-z0-9._-]{0,63}$'};
const idPattern=new RegExp(libraryId.pattern);
const pageFields={library:libraryId,limit:integer(30),offset:integer(10000,0)};
function shortText(value,max=512){return typeof value==='string'&&value.length<=max?value:null;}
function count(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
function percent(value){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?value:null;}
function paginate(items,limit=20,offset=0){return {items:items.slice(offset,offset+limit),total:items.length,offset,limit};}
function parityEntry(id,entry){
  if(!idPattern.test(id)||!isObject(entry))return null;
  const upstream=isObject(entry.upstream)?{name:shortText(entry.upstream.name,200),version:shortText(entry.upstream.version,200)}:null;
  return {library:id,parityPercent:percent(entry.parityPercent),total:count(entry.total),match:count(entry.match),mismatch:count(entry.mismatch),deviations:count(entry.deviations),upstream};
}
register('get_parity_summary','Read stored measured parity aggregates, upstream version and generation timestamp. These are published summaries, not fresh live execution or individual test cases.',schema(pageFields),async({library,limit,offset})=>{
  const data=await webJSON(routeSearch('/api/parity',{lib:library}));
  if(!isObject(data))throw toolError('Invalid parity summary.');
  if(library){
    if(data.library!==library)throw toolError('Parity data does not match the requested library.');
    return {generatedAt:shortText(data.generatedAt,80),source:'published-summary',...parityEntry(library,data)};
  }
  if(!isObject(data.libraries))throw toolError('Invalid parity summary.');
  const rows=Object.entries(data.libraries).map(([id,v])=>parityEntry(id,v)).filter(Boolean).sort((a,b)=>a.library.localeCompare(b.library));
  return {generatedAt:shortText(data.generatedAt,80),source:'published-summary',...paginate(rows,limit,offset)};
});
register('list_parity_runner_coverage','Read aggregate public live-parity catalog coverage: library IDs and prepared case counts only. Presence is not a successful runtime result; this tool never starts a runner.',schema(pageFields),async({library,limit,offset})=>{
  const result=await webJSON('/api/parity/live/catalog');
  if(!isObject(result)||!isObject(result.runners))throw toolError('Invalid parity coverage catalog.');
  const rows=Object.entries(result.runners).filter(([id,v])=>idPattern.test(id)&&isObject(v)&&id===v.id).map(([id,v])=>({library:id,preparedCases:count(v.cases)})).sort((a,b)=>a.library.localeCompare(b.library));
  if(library){const entry=rows.find(row=>row.library===library);return {library,listed:!!entry,preparedCases:entry?.preparedCases??null,source:'public-runner-catalog',observedExecution:false};}
  return {source:'public-runner-catalog',observedExecution:false,...paginate(rows,limit,offset)};
});
async function docsIndex(){
  const raw=await webJSON('/docs/index.json');
  if(!isObject(raw)||!Array.isArray(raw.libraries))throw toolError('Invalid documentation index.');
  const rows=raw.libraries.filter(r=>isObject(r)&&typeof r.lib==='string'&&idPattern.test(r.lib)).map(r=>({library:r.lib,module:shortText(r.module),documentedPackages:count(r.packages),documentedSymbols:count(r.symbols),documentationUrl:`${WEBSITE}/lib/${encodeURIComponent(r.lib)}`})).sort((a,b)=>a.library.localeCompare(b.library));
  return {generatedAt:shortText(raw.generatedAt,80),rows};
}
register('get_documentation_coverage','Read package and symbol counts from the public generated documentation index. Counts describe documentation coverage, not a quality or security certification.',schema(pageFields),async({library,limit,offset})=>{
  const {generatedAt,rows}=await docsIndex();
  if(library){const row=rows.find(r=>r.library===library);if(!row)throw toolError('Library is not listed in the public documentation index.');return {generatedAt,...row};}
  return {generatedAt,...paginate(rows,limit,offset)};
});
register('list_documentation_examples','Read documented example counts by package for one library. This is metadata, not the playground catalog; example source, output, code execution and private content are excluded. Large documentation bundles are reported as unavailable within the bounded MCP budget.',schema({library:libraryId,limit:integer(30),offset:integer(10000,0)},['library']),async({library,limit,offset})=>{
  const {generatedAt,rows}=await docsIndex();
  const record=rows.find(r=>r.library===library);
  if(!record)throw toolError('Library is not listed in the public documentation index.');
  const fallback={...record,generatedAt,examplesAvailable:false,exampleCount:null,reason:'The documentation bundle exceeds the bounded metadata inspection budget. See the public library documentation.'};
  // The index is much smaller than the full per-library files. These conservative
  // index-size thresholds avoid fetching the current multi-megabyte bundles.
  if(record.documentedSymbols>2000||record.documentedPackages>180)return fallback;
  let doc;
  try{doc=await webJSON(`/docs/${encodeURIComponent(library)}.json`);}
  catch(err){if(err instanceof ToolError && err.message.includes('oversized data'))return fallback;throw err;}
  if(!isObject(doc)||doc.module!==record.module||!Array.isArray(doc.packages))throw toolError('Invalid library documentation metadata.');
  const packages=doc.packages.filter(p=>isObject(p)&&shortText(p.importPath)!==null).map(p=>({package:p.importPath,exampleCount:Array.isArray(p.examples)?p.examples.length:0})).sort((a,b)=>a.package.localeCompare(b.package));
  const documented=packages.filter(p=>p.exampleCount>0);
  return {...record,generatedAt:shortText(doc.generatedAt,80)??generatedAt,examplesAvailable:true,exampleCount:documented.reduce((n,p)=>n+p.exampleCount,0),packagesWithExamples:documented.length,...paginate(documented,limit,offset)};
});


// First-party Git and registry metadata only. The Git object store and the
// Go proxy's .mod/.zip/.info file endpoints are deliberately not MCP tools.
const repoNamePattern=/^[a-z0-9][a-z0-9_-]{0,62}$/;
const modulePath={...string(128),pattern:'^goported[.]com/[a-z0-9][a-z0-9_-]{0,62}(/v([2-9]|[1-9][0-9]+))?$'};
const modulePattern=new RegExp(modulePath.pattern);
const versionPattern=/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
function publishedVersion(value,module){
  if(typeof value!=='string'||value.length>128)return false;
  const parsed=value.match(versionPattern);
  if(!parsed||(parsed[4]?.split('.')??[]).some(p=>/^0\d+$/.test(p)))return false;
  const major=module.split('/')[2];
  return major?major===`v${parsed[1]}`:parsed[1]==='0'||parsed[1]==='1';
}
function publicRepository(record){
  if(!isObject(record)||typeof record.name!=='string'||!repoNamePattern.test(record.name))return null;
  const module=`goported.com/${record.name}`;
  if(record.module!==module||!Array.isArray(record.modules))return null;
  const modules=[...new Set(record.modules.filter(m=>typeof m==='string'&&m.length<=128&&modulePattern.test(m)&&(m===module||m.startsWith(module+'/v'))))];
  if(!modules.includes(module))return null;
  return {name:record.name,description:shortText(record.description,1024),module,modules,gitUrl:`${GIT}/${record.name}.git`};
}
register('list_first_party_repositories','List public repositories hosted by GoPorted Git, including their canonical clone URLs and first-party module paths. This is the curated hosted catalog, not all mirrored website libraries.',schema({query:string(100),limit:integer(30),offset:integer(10000,0)}),async({query,limit,offset})=>{
  const data=await fetchUpstream(GIT,'/v1/repositories');
  if(!isObject(data)||!Array.isArray(data.repositories)||data.repositories.length>5000)throw toolError('Invalid public repository catalog.');
  let rows=data.repositories.map(publicRepository).filter(Boolean);
  if(query){const q=query.trim().toLowerCase();rows=rows.filter(r=>r.name.toLowerCase().includes(q)||r.modules.some(m=>m.toLowerCase().includes(q)));}
  rows.sort((a,b)=>a.name.localeCompare(b.name));
  return {source:'goported-git',...paginate(rows,limit,offset)};
});
register('list_registry_versions','List immutable published versions of a first-party GoPorted module in the dedicated Go module registry. This reads only the standard Go proxy version-list endpoint, not an archive.',schema({module:modulePath,limit:integer(30),offset:integer(10000,0)},['module']),async({module,limit,offset})=>{
  const data=await fetchUpstream(REGISTRY,`/${module}/@v/list`,{format:'text'});
  const versions=data.split(/\r?\n/).filter(Boolean);
  if(new Set(versions).size!==versions.length||!versions.every(v=>publishedVersion(v,module)))throw toolError('Invalid public registry version list.');
  return {module,source:'goported-registry',order:'registry-ascending',...paginate(versions,limit,offset)};
});
register('get_registry_latest_version','Read the dedicated registry’s published latest version and Go module version timestamp. This does not fetch source or install a module.',schema({module:modulePath},['module']),async({module})=>{
  const data=await fetchUpstream(REGISTRY,`/${module}/@latest`);
  if(!isObject(data)||!publishedVersion(data.Version,module)||typeof data.Time!=='string'||data.Time.length>80||!Number.isFinite(Date.parse(data.Time)))throw toolError('Invalid public registry latest-version metadata.');
  return {module,version:data.Version,versionTime:data.Time,source:'goported-registry'};
});

// These catalog tools share the REST API's projections and pagination. Public calls
// deliberately omit the caller's Authorization header, even over the service binding.
const platformPage={query:string(128),limit:integer(100),offset:integer(10000,0)};
const apiCatalog=(ctx,route,params)=>apiJSON(ctx.env,routeSearch('/v1/catalog/'+route,params),{});
register('list_platform_repositories','Browse public Git repositories, including hosted-only repositories without published modules.',schema(platformPage),async({query,limit,offset},ctx)=>apiCatalog(ctx,'repositories',{q:query,limit,offset}));
register('get_repository_metadata','Get public metadata for a first-party repository by name. Module association does not prove publication.',schema({name:{...string(63),pattern:'^[a-z0-9][a-z0-9_-]{0,62}$'}},['name']),async({name},ctx)=>apiCatalog(ctx,'repository',{name}));
register('list_registry_modules','Search the published Go module registry, including module paths and publication sources.',schema(platformPage),async({query,limit,offset},ctx)=>apiCatalog(ctx,'modules',{q:query,limit,offset}));
register('list_package_dependencies','Read a paginated list of direct imports or reverse import relationships from the public package catalog.',schema({id:{...string(300),pattern:'^[A-Za-z0-9][A-Za-z0-9._~+-]*(/[A-Za-z0-9][A-Za-z0-9._~+-]*)*$'},direction:enumeration(['imports','importedBy']),limit:integer(100),offset:integer(10000,0)},['id']),async({id,direction,limit,offset},ctx)=>apiCatalog(ctx,'dependencies',{id,direction,limit,offset}));

const statusFields=['id','kind','state','ownerId','package','version','createdAt','updatedAt'];
function ownStatus(record,id) {
  if(!isObject(record) || record.ownerId!==id) return null;
  return Object.fromEntries(statusFields.filter(k=>has(record,k)).map(k=>[k,record[k]]));
}
register('list_my_submissions','List or search status metadata for your own submitted packages, versions, patches or fixes. Private content and other users’ submissions are excluded.',schema({kind:kindSchema,query:string(240),limit:integer(30),offset:integer(10000,0)},['kind']),async({kind,query,limit,offset},ctx)=>{
  const route=routeSearch(`/v1/${kind}${query?'/search':''}`,{q:query,limit:limit??20,offset:offset??0});
  const data=await apiJSON(ctx.env,route,{token:ctx.auth.token});
  if(!isObject(data)||!Array.isArray(data.items))throw toolError('Invalid submission response.');
  return {items:data.items.map(item=>ownStatus(item,ctx.auth.principal.id)).filter(Boolean)};
},{auth:true});
register('get_my_submission','Read status metadata for your own submission by ID; not the private fix or source contents.',schema({kind:kindSchema,id:string(128)},['kind','id']),async({kind,id},ctx)=>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw invalid('Invalid submission ID.');
  const data=await apiJSON(ctx.env,`/v1/${kind}/${encodeURIComponent(id)}`,{token:ctx.auth.token});
  const result=ownStatus(data,ctx.auth.principal.id);
  if(!result)throw toolError('The requested submission was not found.');
  return result;
},{auth:true});

const common={title,package:{...string(240),pattern:'^[A-Za-z0-9][A-Za-z0-9._~-]*(/[A-Za-z0-9][A-Za-z0-9._~-]*)*$'},summary,sourceURL:url,issueURL:{...url,description:'HTTPS link to a GitHub issue.'}};
function createContribution(name,kind,description,extra,required) {
  register(name,description,schema({...common,...extra},['title','package','summary',...required]),async(args,ctx)=>{
    if (args.issueURL) { const issue=new URL(args.issueURL); if(issue.hostname!=='github.com'||!/^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/[1-9][0-9]*\/?$/.test(issue.pathname)||issue.search)throw invalid('issueURL must be a GitHub issue URL.'); }
    if (kind==='fixes' && args.mode==='propose' && !args.patchURL)throw invalid('patchURL is required for a proposed fix.');
    const record=await apiJSON(ctx.env,`/v1/${kind}`,{method:'POST',body:args,token:ctx.auth.token});
    const own=ownStatus(record,ctx.auth.principal.id);
    if(!own) throw toolError('The service did not return a recognizable submission status.');
    return own;
  },{write:true,auth:true});
}
createContribution('submit_package','packages','Propose a new GoPorted package for human review. Does not publish, execute or import code.',{version},[]);
createContribution('submit_version','versions','Propose a package version upgrade for human review. Does not publish or install the version.',{version},['version']);
createContribution('submit_patch','patches','Propose a patch for human review by recording a summary and optional source link. Does not apply or execute a patch.',{version,patchURL:url},[]);
createContribution('request_fix','fixes','Report a package maintenance issue or request a fix for a human reviewer. Include only high-level issue metadata, not exploit procedures, test payloads or credentials.',{version,mode:enumeration(['request','propose']),cveTags:{type:'array',items:{...string(64),pattern:'^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'},maxItems:10},patchURL:url},[]);

export const toolList = tools;
export async function callTool(params,ctx) {
  if(!isObject(params)||typeof params.name!=='string')throw invalid('Tool name is required.');
  const tool=handlers.get(params.name);
  if(!tool)throw invalid('Unknown tool.');
  const args=has(params,'arguments')?params.arguments:{};
  validate(args,tool.inputSchema);
  if(tool.auth)ctx={...ctx,auth:await authorize(ctx.env,ctx.request,tool.write?'submissions:write':'submissions:read')};
  try {
    const data=await tool.handler(args,ctx);
    const object=isObject(data)?data:{items:data};
    return {content:[{type:'text',text:JSON.stringify(object)}],structuredContent:object,isError:false};
  } catch(error) {
    if(error instanceof ToolError)return {content:[{type:'text',text:error.message}],isError:true};
    throw error;
  }
}
