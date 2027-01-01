// Fixed public read operations. Client inputs are variables only; never a URL or GraphQL document.
const ENDPOINT = 'https://goported.com/api/graphql';
const MAX_BYTES = 512 * 1024;
const MAX_LIBRARIES = 1000;
const PKG_FIELDS = 'id importPath name library synopsis symbolCount';
const QUERIES = {
  libraries: {query:'query CatalogLibraries { libraries { id name packageCount symbolCount parityAfter } }',root:'libraries'},
  packages: {query:'query CatalogPackages($library:String,$q:String,$first:Int) { packages(library:$library,search:$q,first:$first) { '+PKG_FIELDS+' } }',root:'packages'},
  package: {query:'query CatalogPackage($id:ID!) { package(id:$id) { '+PKG_FIELDS+' } }',root:'package'},
  docs: {query:'query CatalogDocs($q:String!,$first:Int) { search(q:$q,first:$first) { id name kind packageImportPath library signature doc anchor score } }',root:'search'}
};
export class CatalogError extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
function invalid(message){throw new CatalogError(400,'validation_error',message);}
function unavailable(){return new CatalogError(502,'catalog_unavailable','Public catalog is temporarily unavailable');}
function queryParams(url,keys){
  const p=url.searchParams;
  for (const key of p.keys()) if(!keys.includes(key)||p.getAll(key).length!==1) invalid('Unsupported or repeated query parameter: '+key.slice(0,64));
  return p;
}
function textParam(p,key,required,max=240){
  const raw=p.get(key);
  if(raw===null&&!required)return undefined;
  const value=raw?.trim();
  if(!value||value.length>max||/[\u0000-\u001f\u007f]/.test(value))invalid('Invalid '+key);
  return value;
}
function countParam(p,defaultValue,max){
  const raw=p.get('limit');
  if(raw===null)return defaultValue;
  if(!/^\d+$/.test(raw)||Number(raw)<1||Number(raw)>max)invalid('limit must be between 1 and '+max);
  return Number(raw);
}
async function readResponse(res){
  if(!res.ok||!res.body)throw unavailable();
  const reader=res.body.getReader();
  let size=0, data='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();throw unavailable();}
      data+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  }finally{reader.releaseLock();}
}
function str(value,max,required=false){
  if(typeof value==='string'&&(!required||value.length>0))return value.slice(0,max);
  if(required)throw unavailable();
  return null;
}
function num(value){if(!Number.isSafeInteger(value)||value<0)throw unavailable();return value;}
function packageRecord(o){
  if(!o||typeof o!=='object')throw unavailable();
  return {id:str(o.id,300,true),importPath:str(o.importPath,300,true),name:str(o.name,120,true),
    library:str(o.library,64,true),synopsis:str(o.synopsis,600),symbolCount:num(o.symbolCount)};
}
function libraryRecord(o){
  if(!o||typeof o!=='object')throw unavailable();
  return {id:str(o.id,64,true),name:str(o.name,160,true),packageCount:num(o.packageCount),symbolCount:num(o.symbolCount),parityAfter:str(o.parityAfter,64)};
}
function docRecord(o){
  if(!o||typeof o!=='object')throw unavailable();
  return {id:str(o.id,300,true),name:str(o.name,120,true),kind:str(o.kind,32,true),packageImportPath:str(o.packageImportPath,300,true),
    library:str(o.library,64,true),signature:str(o.signature,300),doc:str(o.doc,600),anchor:str(o.anchor,200),
    score:Number.isFinite(o.score)?o.score:0};
}
async function execute(key,variables,fetcher) {
  const op=QUERIES[key];
  let stage='transport';
  try{
    const request=new Request(ENDPOINT,{
      method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({query:op.query,variables}),redirect:'manual',signal:AbortSignal.timeout(8000)
    });
    const resp=await fetcher(request);
    stage=resp.ok?'decode':'http '+resp.status;
    const payload=await readResponse(resp);
    stage='shape';
    if(!payload?.data||payload.errors?.length||!(op.root in payload.data))throw unavailable();
    return payload.data[op.root];
  }catch {
    // Diagnostics only: never include query text, credentials, upstream body, or user variables.
    console.warn('Catalog upstream unavailable',key,stage);
    throw unavailable();
  }
}
function listResult(raw,limit,project){
  if(!Array.isArray(raw))throw unavailable();
  const items=raw.slice(0,limit).map(project);
  return {items,total:items.length,limit};
}
// Workers' global fetch must retain its global receiver, unlike a detached function reference.
export async function readCatalog(url,fetcher=request=>globalThis.fetch(request)){
  const key=url.pathname.replace(/^\/v1\/catalog\//,'');
  if(key==='libraries'){
    queryParams(url,[]);
    return listResult(await execute(key,{},fetcher),MAX_LIBRARIES,libraryRecord);
  }
  if(key==='packages'){
    const p=queryParams(url,['q','library','limit']);
    const q=textParam(p,'q',false), library=textParam(p,'library',false,64), limit=countParam(p,50,100);
    if(library&&!/^[a-z0-9][a-z0-9._-]*$/.test(library))invalid('Invalid library');
    return listResult(await execute(key,{q,library,first:limit},fetcher),limit,packageRecord);
  }
  if(key==='package'){
    const p=queryParams(url,['id']);
    const id=textParam(p,'id',true,300);
    if(!/^[A-Za-z0-9][A-Za-z0-9._~+-]*(\/[A-Za-z0-9][A-Za-z0-9._~+-]*)*$/.test(id))invalid('Invalid package id');
    const item=await execute(key,{id},fetcher);
    if(item===null)throw new CatalogError(404,'not_found','Package not found');
    return packageRecord(item);
  }
  if(key==='docs'){
    const p=queryParams(url,['q','limit']);
    const q=textParam(p,'q',true), limit=countParam(p,20,50);
    return listResult(await execute(key,{q,first:limit},fetcher),limit,docRecord);
  }
  throw new CatalogError(404,'not_found','Route not found');
}
