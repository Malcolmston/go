import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const api = 'https://api.goported.com';
const mcp = 'https://mcp.goported.com/mcp';
const contributor = process.argv[2] ? (await readFile(process.argv[2], 'utf8')).trim() : null;
const reviewer = process.argv[3] ? (await readFile(process.argv[3], 'utf8')).trim() : null;
let count=0;
async function request(url, expected, options={}) {
  const r=await fetch(url,{ ...options,signal:AbortSignal.timeout(20000),redirect:'error'});
  if (r.status!==expected) throw new Error(`${options.method??'GET'} ${new URL(url).pathname}: expected ${expected}, got ${r.status}`);
  count++; return r.status===204 ? null : r.json();
}
function apiCall(path,expected,method='GET',token,body,etag) {
  return request(api+path,expected,{method,headers:{ ...(token?{Authorization:`Bearer ${token}`} : {}), ...(body ? {'Content-Type':'application/json'} : {}), ...(etag ? {'If-Match':etag} : {})},body:body?JSON.stringify(body):undefined});
}
let rpcID=0;
async function rpc(method,params,token,expected=200){
  return request(mcp,expected,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++rpcID,method,params})});
}
const health=await apiCall('/health',200); assert.equal(health.database,'ready');
const spec=await apiCall('/openapi.json',200); assert.ok(spec.paths);
const pub=await apiCall('/v1/catalog/libraries',200); assert.ok(pub.items.length>0);
const packages=await apiCall('/v1/catalog/packages?q=axios&limit=3',200); assert.ok(packages.items.length>0);
assert.ok(await apiCall('/v1/catalog/package?id='+encodeURIComponent(packages.items[0].id),200));
const docs=await apiCall('/v1/catalog/docs?q=router&limit=3',200); assert.ok(docs.items.length>0);
assert.ok((await request('https://mcp.goported.com/health',200)).status==='ok');
for(const kind of ['packages','versions','patches','fixes']) await apiCall(`/v1/${kind}`,401);
const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'goported-production-smoke',version:'1'}}); assert.equal(init.result.serverInfo.name,'goported');
const tools=await rpc('tools/list',{}); assert.ok(tools.result.tools.some(x=>x.name==='get_package')); console.log(`MCP lists ${tools.result.tools.length} tools`);
const result=await rpc('tools/call',{name:'list_libraries',arguments:{}}); assert.ok(!result.result.isError); const libraries=result.result.structuredContent.libraries; assert.ok(libraries.length>0); console.log(`MCP returns ${libraries.length} public libraries`);
const pkgResult=await rpc('tools/call',{name:'search_packages',arguments:{query:'axios',limit:5}}); assert.ok(!pkgResult.result.isError); const pkg=pkgResult.result.structuredContent.packages[0]; assert.ok(pkg.id);
const dep=await rpc('tools/call',{name:'get_package',arguments:{id:pkg.id}}); assert.ok(dep.result.structuredContent.package.id);
const doc=await rpc('tools/call',{name:'search_documentation',arguments:{query:'axios',limit:3}}); assert.ok(!doc.result.isError); assert.ok(Array.isArray(doc.result.structuredContent.hits));
const git=await request('https://git.goported.com/health',200); assert.equal(git.catalog,'ready');
const registry=await request('https://registry.goported.com/health',200); assert.equal(registry.catalog,'ready');
const hosted=await rpc('tools/call',{name:'list_first_party_repositories',arguments:{query:'registry-demo'}}); assert.ok(!hosted.result.isError); assert.ok(hosted.result.structuredContent.items.some(x=>x.name==='registry-demo'));
const versions=await rpc('tools/call',{name:'list_registry_versions',arguments:{module:'goported.com/registry-demo'}}); assert.ok(versions.result.structuredContent.items.includes('v0.1.0'));
const latest=await rpc('tools/call',{name:'get_registry_latest_version',arguments:{module:'goported.com/registry-demo'}}); assert.equal(latest.result.structuredContent.version,'v0.1.0');
await rpc('tools/call',{name:'submit_package',arguments:{title:'smoke',package:'goported.com/qa-test',summary:'smoke'}},undefined,401);
if(contributor && reviewer) {
  const me=await apiCall('/v1/auth/me',200,'GET',contributor); const rev=await apiCall('/v1/auth/me',200,'GET',reviewer); assert.notEqual(me.id,rev.id);
  for(const kind of ['packages','versions','patches','fixes']) {
    const body={title:`QA smoke ${kind}`,package:'goported.com/platform-smoke-test',summary:'Synthetic deployment verification. Not a real submission.',...(kind==='versions'?{version:'v0.0.1'}:{}),...(kind==='fixes'?{mode:'request',cveTags:['QA-METADATA-TEST'],issueURL:'https://github.com/example/example/issues/1'}:{})};
    const item=await apiCall(`/v1/${kind}`,201,'POST',contributor,body); assert.equal(item.state,'pending');
    const path=`/v1/${kind}/${item.id}`;
    assert.equal((await apiCall(path,200,'GET',contributor)).id,item.id);
    assert.equal((await apiCall(`/v1/${kind}/search?q=platform-smoke-test`,200,'GET',contributor)).total,1);
    await apiCall(path,404,'GET',reviewer);
    assert.equal((await apiCall(path+'?review=1',200,'GET',reviewer)).id,item.id);
    const replacement=await apiCall(path,200,'PUT',contributor,{...body,summary:'Synthetic replacement'},'"1"'); assert.equal(replacement.revision,2);
    const patch=await apiCall(path,200,'PATCH',contributor,{summary:'Synthetic patch'},'"2"'); assert.equal(patch.revision,3);
    if(kind==='packages') await apiCall(path,412,'PATCH',contributor,{summary:'Stale'},'"1"');
    await apiCall(path,204,'DELETE',contributor);
    assert.equal((await apiCall(path,200,'GET',contributor)).state,'withdrawn');
  }
  const contributed=await rpc('tools/call',{name:'submit_package',arguments:{title:'MCP smoke test',package:'goported.com/platform-smoke-test',summary:'Synthetic moderated submission'}},contributor);
  assert.equal(contributed.result.structuredContent.state,'pending');
  const id=contributed.result.structuredContent.id;
  const reviewed=await apiCall(`/v1/packages/${id}/review`,200,'POST',reviewer,{state:'rejected',reviewerNote:'Synthetic deployment verification only'}); assert.equal(reviewed.state,'rejected');
  console.log('All four contribution workflows and authenticated MCP submission/reviewer separation passed');
}
console.log(`${count} production HTTP assertions passed`);
