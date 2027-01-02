import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/index.js';

const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;});
const token='Bearer gptd_'+ 'a'.repeat(43);
const request=(data,headers={})=>new Request('https://mcp.goported.com/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...headers},body:JSON.stringify(data)});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',id,method,params});
const modern=(method,params={},id=1)=>rpc(method,{...params,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientInfo':{name:'test',version:'1'},'io.modelcontextprotocol/clientCapabilities':{}}},id);
const modernHeaders=(method,name)=>({'MCP-Protocol-Version':'2026-07-28','Mcp-Method':method,...(name?{'Mcp-Name':name}:{})});
const call=(name,args)=>rpc('tools/call',{name,arguments:args});
const wire=async(data,env={},headers={})=>{const response=await handle(request(data,headers),env);return{status:response.status,body:await response.json(),headers:response.headers};};
const auth=(_method,scope)=>({id:'member-1',scopes:[scope]});
const api=(fn)=>({API:{fetch:async req=>fn(req,new URL(req.url))}});

test('legacy initialization negotiates supported version and static tool discovery',async()=>{
 const {status,body}=await wire(rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}));
 assert.equal(status,200);assert.equal(body.result.protocolVersion,'2025-11-25');
 const list=await wire(rpc('tools/list'));assert.ok(list.body.result.tools.find(t=>t.name==='list_libraries'));
 assert.ok(list.body.result.tools.every(t=>t.inputSchema.additionalProperties===false));
 assert.ok(!list.body.result.tools.some(t=>/execute|shell|review|delete|exploit|arbitrary/i.test(t.name)));
 assert.equal((await handle(request({jsonrpc:'2.0',method:'notifications/initialized'}))).status,202);
});
test('modern discovery, version negotiation and mirrored headers',async()=>{
 const r=await wire(modern('server/discover'),{},modernHeaders('server/discover'));
 assert.equal(r.status,200);assert.equal(r.body.result.resultType,'complete');assert.ok(r.body.result.supportedVersions.includes('2026-07-28'));
 const invalid=await wire(modern('tools/list'),{},modernHeaders('tools/call','site_status'));
 assert.equal(invalid.status,400);assert.equal(invalid.body.error.code,-32020);
 const unsupported=modern('tools/list');unsupported.params._meta['io.modelcontextprotocol/protocolVersion']='2099-01-01';
 const rejected=await wire(unsupported,{}, {'MCP-Protocol-Version':'2099-01-01','Mcp-Method':'tools/list'});
 assert.equal(rejected.status,400);assert.equal(rejected.body.error.code,-32022);
 assert.equal((await wire(modern('tools/call',{name:'site_status',arguments:{}}),{},modernHeaders('tools/call','search_packages'))).body.error.code,-32020);
});
test('public catalog receives only fixed GraphQL and search parameters; no credential leaks',async()=>{
 globalThis.fetch=async(req)=>{
  assert.equal(new URL(req.url).origin,'https://goported.com');assert.equal(req.headers.get('Authorization'),null);
  if(req.url.includes('/api/graphql')) {
   const json=await req.json();assert.match(json.query,/^query Packages\(/);assert.equal(json.variables.search,'fmt');assert.equal(json.variables.first,10);
   return Response.json({data:{packages:[{id:'fmt',importPath:'goported.com/fmt'}]}});
  }
  assert.equal(new URL(req.url).pathname,'/api/search');assert.equal(new URL(req.url).searchParams.get('q'),'a&b');return Response.json({hits:[]});
 };
 const result=await wire(call('search_packages',{query:'fmt',limit:10}),{}, {Authorization:token});assert.equal(result.body.result.structuredContent.packages[0].id,'fmt');
 assert.equal((await wire(call('search_documentation',{query:'a&b'}))).body.result.isError,false);
});
test('unknown tools, malformed fields, oversized input, and origin validation',async()=>{
 globalThis.fetch=()=>assert.fail('must not call upstream');
 assert.equal((await wire(call('arbitrary_fetch',{url:'https://example.com'}))).body.error.code,-32602);
 assert.equal((await wire(call('get_package',{id:'example',query:'malicious'}))).body.error.code,-32602);
 assert.equal((await wire(call('search_packages',{query:'x',limit:9999}))).body.error.code,-32602);
 assert.equal((await wire(call('submit_package',{title:'x'.repeat(70000),package:'x',summary:'x'}))).status,413);
 assert.equal((await wire(rpc('tools/list'),{}, {Origin:'https://random.example'})).status,403);
 assert.equal((await wire(rpc('tools/list'),{}, {Origin:'https://goported.com'})).headers.get('Access-Control-Allow-Origin'),'https://goported.com');
});
test('rejects unauthenticated writes before the API is called',async()=>{
 const env=api(()=>assert.fail('API called before bearer authentication'));
 const r=await wire(call('submit_package',{title:'Proposal',package:'goported.com/test',summary:'Maintenance proposal'}),env);
 assert.equal(r.status,401);assert.match(r.headers.get('WWW-Authenticate'),/^Bearer/);
});
test('requires scope, only creates a review submission, never accepts owner or state fields',async()=>{
 let writes=0;
 const env=api(async(req,url)=>{
  assert.equal(url.origin,'https://api.goported.com');assert.equal(req.headers.get('Authorization'),token);
  if(url.pathname==='/v1/auth/me')return Response.json(auth(null,'submissions:write'));
  assert.equal(url.pathname,'/v1/versions');assert.equal(req.method,'POST');
  const body=await req.json();assert.equal(body.package,'goported.com/test');assert.equal(body.version,'v1.0.0');assert.equal(body.state,undefined);assert.equal(body.ownerId,undefined);writes++;
  return Response.json({id:'v1',ownerId:'member-1',state:'pending',kind:'versions',summary:'private data',version:'v1.0.0'},{status:201});
 });
 const args={title:'New version',package:'goported.com/test',summary:'Maintenance update',version:'v1.0.0'};
 const r=await wire(call('submit_version',args),env,{Authorization:token});assert.equal(r.body.result.structuredContent.state,'pending');assert.equal(r.body.result.structuredContent.summary,undefined);assert.equal(writes,1);
 assert.equal((await wire(call('submit_version',{...args,state:'published'}),env,{Authorization:token})).body.error.code,-32602);assert.equal(writes,1);
 const denied=await wire(call('submit_version',args),api(()=>Response.json(auth(null,'submissions:read'))),{Authorization:token});assert.equal(denied.status,403);
});
test('submission retrieval filters non-owners and private content even with reviewer token',async()=>{
 const env=api((req,url)=>{
   if(url.pathname==='/v1/auth/me')return Response.json({id:'member-1',scopes:['submissions:read','submissions:review']});
   assert.equal(url.searchParams.get('review'),null);
   if(url.pathname.endsWith('/some-other-id'))return Response.json({id:'other',ownerId:'member-2'});
   assert.equal(url.pathname,'/v1/fixes/search');
   return Response.json({items:[{id:'mine',ownerId:'member-1',state:'pending',summary:'private',patchURL:'https://example.com/private',cveTags:['CVE-2024-0000']},{id:'other',ownerId:'member-2',summary:'secret'}],total:2});
 });
 const r=await wire(call('list_my_submissions',{kind:'fixes',query:'maintained'}),env,{Authorization:token});
 assert.deepEqual(r.body.result.structuredContent.items,[{id:'mine',ownerId:'member-1',state:'pending'}]);
 const denied=await wire(call('get_my_submission',{kind:'fixes',id:'some-other-id'}),env,{Authorization:token});assert.equal(denied.body.result.isError,true);
});
test('does not follow arbitrary redirects or forward upstream error details',async()=>{
 globalThis.fetch=async req=>{assert.equal(req.redirect,'manual');return new Response('sensitive upstream details',{status:503});};
 const r=await wire(call('site_status',{}));assert.equal(r.body.result.isError,true);assert.ok(!JSON.stringify(r).includes('sensitive upstream details'));
});
test('resource read accepts only fixed resource URIs and legacy GET returns method not allowed',async()=>{
 globalThis.fetch=()=>assert.fail('must not call upstream');
 const r=await wire(rpc('resources/read',{uri:'file:///etc/passwd'}));assert.equal(r.body.error.code,-32602);
 const docs=await wire(rpc('resources/read',{uri:'goported://mcp-guide'}));assert.equal(docs.body.result.contents[0].uri,'goported://mcp-guide');
 assert.equal((await handle(new Request('https://mcp.goported.com/mcp'))).status,405);
});
test('all request errors and malformed notifications have no side effects',async()=>{
 globalThis.fetch=()=>assert.fail('must not call upstream');
 assert.equal((await wire({jsonrpc:'2.0',method:'tools/call',params:{name:'site_status'}})).status,400);
 const response=await handle(new Request('https://mcp.goported.com/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad json'}));assert.equal(response.status,400);assert.equal((await response.json()).error.code,-32700);
});

test('rate limits requests at the edge, and fails closed if required binding is absent',async()=>{
 const env={MCP_RATE_LIMIT:{limit:async ({key})=>{assert.equal(key,'192.0.2.1');return {success:false};}},MCP_REQUIRE_RATE_LIMIT:'1'};
 const limited=await wire(rpc('tools/list'),env,{'CF-Connecting-IP':'192.0.2.1'});assert.equal(limited.status,429);assert.equal(limited.headers.get('Retry-After'),'60');
 assert.equal((await wire(rpc('tools/list'),{MCP_REQUIRE_RATE_LIMIT:'1'})).status,503);
});

test('published parity summary projects aggregate counts only and distinguishes it from live execution',async()=>{
 const entry={parityPercent:98.91,total:184,match:182,mismatch:2,deviations:1,upstream:{name:'express',version:'4.21.2',raw:'hidden-extra'},caseResults:[{payload:'never return'}],privateData:'never return'};
 globalThis.fetch=async req=>{
   const u=new URL(req.url);assert.equal(u.origin,'https://goported.com');assert.equal(u.pathname,'/api/parity');assert.equal(req.method,'GET');assert.equal(req.headers.get('Authorization'),null);
   if(u.searchParams.has('lib')){assert.equal(u.searchParams.get('lib'),'express');return Response.json({generatedAt:'2027-01-01',library:'express',...entry});}
   return Response.json({generatedAt:'2027-01-01',libraries:{express:entry,axios:entry}});
 };
 const detail=await wire(call('get_parity_summary',{library:'express'}),{}, {Authorization:token});
 assert.deepEqual(detail.body.result.structuredContent,{generatedAt:'2027-01-01',source:'published-summary',library:'express',parityPercent:98.91,total:184,match:182,mismatch:2,deviations:1,upstream:{name:'express',version:'4.21.2'}});
 const pages=await wire(call('get_parity_summary',{limit:1,offset:1}));assert.equal(pages.body.result.structuredContent.total,2);assert.equal(pages.body.result.structuredContent.items[0].library,'express');
 assert.ok(!JSON.stringify(pages.body).includes('never return'));
});
test('public runner coverage never invokes execution or exposes runtime configuration',async()=>{
 globalThis.fetch=async req=>{assert.equal(req.url,'https://goported.com/api/parity/live/catalog');assert.equal(req.method,'GET');return Response.json({runners:{express:{id:'express',cases:8,group:'secret-runner-group',snapshotId:'secret',gitSha:'secret',entry:'secret'},inconsistent:{id:'other',cases:20}}});};
 const row=await wire(call('list_parity_runner_coverage',{library:'express'}));
 assert.deepEqual(row.body.result.structuredContent,{library:'express',listed:true,preparedCases:8,source:'public-runner-catalog',observedExecution:false});
 const absent=await wire(call('list_parity_runner_coverage',{library:'axios'}));assert.equal(absent.body.result.structuredContent.listed,false);assert.equal(absent.body.result.structuredContent.preparedCases,null);
 const list=await wire(call('list_parity_runner_coverage',{}));assert.equal(list.body.result.structuredContent.total,1);assert.ok(!JSON.stringify(list.body).includes('secret'));
});
test('documentation coverage and example metadata use the fixed index and bounded public docs data',async()=>{
 const visited=[];
 globalThis.fetch=async req=>{
   const u=new URL(req.url);visited.push(u.pathname);assert.equal(u.origin,'https://goported.com');assert.equal(req.method,'GET');assert.equal(req.headers.get('Authorization'),null);
   if(u.pathname==='/docs/index.json')return Response.json({generatedAt:'2027-01-01',libraries:[{lib:'sled',module:'goported.com/sled',packages:2,symbols:8,private:'secret'},{lib:'algebra',module:'goported.com/algebra',packages:101,symbols:15132}]});
   assert.equal(u.pathname,'/docs/sled.json');
   return Response.json({module:'goported.com/sled',generatedAt:'2027-01-01',packages:[{importPath:'goported.com/sled',doc:'secret',examples:[{name:'secret',code:'secret',output:'secret'}]},{importPath:'goported.com/sled/internal',examples:[]}]});
 };
 const coverage=await wire(call('get_documentation_coverage',{library:'sled'}));assert.deepEqual(visited,['/docs/index.json']);assert.equal(coverage.body.result.structuredContent.documentedPackages,2);
 const examples=await wire(call('list_documentation_examples',{library:'sled'}));assert.deepEqual(visited,['/docs/index.json','/docs/index.json','/docs/sled.json']);assert.equal(examples.body.result.structuredContent.exampleCount,1);assert.deepEqual(examples.body.result.structuredContent.items,[{package:'goported.com/sled',exampleCount:1}]);assert.ok(!JSON.stringify(examples.body).includes('secret'));
 const large=await wire(call('list_documentation_examples',{library:'algebra'}));assert.equal(visited.at(-1),'/docs/index.json');assert.equal(large.body.result.structuredContent.examplesAvailable,false);assert.equal(large.body.result.structuredContent.exampleCount,null);
 const invalid=await wire(call('list_documentation_examples',{library:'../../api/playground'}));assert.equal(invalid.body.error.code,-32602);
 const unknown=await wire(call('list_documentation_examples',{library:'absent'}));assert.equal(unknown.body.result.isError,true);
});
test('example metadata gracefully falls back if an indexed document exceeds response budget',async()=>{
 globalThis.fetch=async req=>{
   if(req.url.endsWith('/docs/index.json'))return Response.json({libraries:[{lib:'large',module:'goported.com/large',packages:10,symbols:5}]});
   assert.equal(req.url,'https://goported.com/docs/large.json');return new Response('cannot inspect body',{headers:{'Content-Length':'1048577'}});
 };
 const result=await wire(call('list_documentation_examples',{library:'large'}));assert.equal(result.body.result.structuredContent.examplesAvailable,false);assert.equal(result.body.result.structuredContent.exampleCount,null);
});

test('first-party Git catalog reads only fixed host, filters foreign module paths and reconstructs canonical clone URLs',async()=>{
 globalThis.fetch=async req=>{
   assert.equal(req.url,'https://git.goported.com/v1/repositories');assert.equal(req.method,'GET');assert.equal(req.headers.get('Authorization'),null);assert.equal(req.redirect,'manual');
   return Response.json({repositories:[
     {name:'alpha',description:'Public alpha',module:'goported.com/alpha',modules:['goported.com/alpha','goported.com/alpha/v2','other.example/alpha','goported.com/foreign'],gitUrl:'https://example.com/not-ours',internalSnapshot:'private'},
     {name:'beta',module:'goported.com/beta',modules:['goported.com/beta']},
     {name:'foreign',module:'other.example/foreign',modules:['other.example/foreign']}
   ]});
 };
 const r=await wire(call('list_first_party_repositories',{query:'alpha'}),{},{Authorization:token});
 assert.deepEqual(r.body.result.structuredContent,{source:'goported-git',items:[{name:'alpha',description:'Public alpha',module:'goported.com/alpha',modules:['goported.com/alpha','goported.com/alpha/v2'],gitUrl:'https://git.goported.com/alpha.git'}],total:1,offset:0,limit:20});
 assert.ok(!JSON.stringify(r.body).includes('private'));assert.ok(!JSON.stringify(r.body).includes('not-ours'));
 const page=await wire(call('list_first_party_repositories',{limit:1,offset:1}));assert.equal(page.body.result.structuredContent.items[0].name,'beta');assert.equal(page.body.result.structuredContent.total,2);
});
test('published version listing reads the standard text endpoint only and validates module majors',async()=>{
 globalThis.fetch=async req=>{
   assert.equal(new URL(req.url).origin,'https://registry.goported.com');assert.equal(req.method,'GET');assert.equal(req.headers.get('Accept'),'text/plain');assert.equal(req.headers.get('Authorization'),null);assert.equal(req.redirect,'manual');
   if(req.url==='https://registry.goported.com/goported.com/alpha/@v/list')return new Response('v0.1.0\nv1.0.0-rc.1\nv1.0.0\n');
   if(req.url==='https://registry.goported.com/goported.com/alpha/v2/@v/list')return new Response('v2.0.0\r\nv2.1.0\r\n');
   assert.fail('unexpected registry endpoint');
 };
 const versions=await wire(call('list_registry_versions',{module:'goported.com/alpha',limit:2,offset:1}),{},{Authorization:token});
 assert.deepEqual(versions.body.result.structuredContent,{module:'goported.com/alpha',source:'goported-registry',order:'registry-ascending',items:['v1.0.0-rc.1','v1.0.0'],total:3,offset:1,limit:2});
 const v2=await wire(call('list_registry_versions',{module:'goported.com/alpha/v2'}));assert.deepEqual(v2.body.result.structuredContent.items,['v2.0.0','v2.1.0']);
});
test('registry latest returns version and timestamp metadata without artifact links or executable content',async()=>{
 globalThis.fetch=async req=>{
   assert.equal(req.method,'GET');assert.equal(req.url,'https://registry.goported.com/goported.com/alpha/@latest');assert.equal(req.headers.get('Authorization'),null);
   return Response.json({Version:'v1.0.0',Time:'2027-01-01T00:00:00Z',Origin:{internal:'secret'},artifact:'private'});
 };
 const result=await wire(call('get_registry_latest_version',{module:'goported.com/alpha'}));
 assert.deepEqual(result.body.result.structuredContent,{module:'goported.com/alpha',version:'v1.0.0',versionTime:'2027-01-01T00:00:00Z',source:'goported-registry'});assert.ok(!JSON.stringify(result.body).includes('secret'));
});
test('registry calls reject foreign hosts and paths before fetching, and malformed upstream data is not returned',async()=>{
 globalThis.fetch=()=>assert.fail('must not fetch invalid public module path');
 for (const module of [
   'https://example.com/a',
   'other.example/alpha',
   'goported.com/../invalid',
   'goported.com/a%2F..',
   'goported.com/a/v1',
   'goported.com/a/@v/v1.0.0.zip',
 ]) {
  assert.equal((await wire(call('list_registry_versions',{module}))).body.error.code,-32602);
 }
 const malformed=['v2.0.0\n','v1.0.0\nmalformed private data\n','v1.0.0-01\n','v1.0.0\nv1.0.0\n'];
 for(const text of malformed){globalThis.fetch=()=>new Response(text);const result=await wire(call('list_registry_versions',{module:'goported.com/alpha'}));assert.equal(result.body.result.isError,true);assert.ok(!JSON.stringify(result.body).includes(text));}
 globalThis.fetch=()=>new Response('private data',{status:404});assert.equal((await wire(call('list_registry_versions',{module:'goported.com/unknown'}))).body.result.isError,true);
});


test('expanded MCP catalog uses fixed API binding paths, no bearer forwarding and bounded inputs',async()=>{
 const visited=[];
 const env=api((request,url)=>{
   assert.equal(url.origin,'https://api.goported.com');assert.equal(request.method,'GET');assert.equal(request.headers.get('Authorization'),null);assert.equal(request.redirect,'manual');
   visited.push(url.pathname);
   if(url.pathname.endsWith('/repositories'))assert.equal(url.searchParams.get('q'),'a&b');
   if(url.pathname.endsWith('/dependencies'))assert.equal(url.searchParams.get('direction'),'importedBy');
   return Response.json({items:[],total:0});
 });
 for(const [name,args] of [
  ['list_platform_repositories',{query:'a&b',limit:10,offset:5}],
  ['get_repository_metadata',{name:'alpha'}],
  ['list_registry_modules',{query:'alpha'}],
  ['list_package_dependencies',{id:'goported.com/alpha',direction:'importedBy'}]
 ]) assert.equal((await wire(call(name,args),env,{Authorization:token})).body.result.isError,false);
 assert.deepEqual(visited,['/v1/catalog/repositories','/v1/catalog/repository','/v1/catalog/modules','/v1/catalog/dependencies']);
 assert.equal((await wire(call('get_repository_metadata',{name:'../alpha'}),env)).body.error.code,-32602);
 assert.equal((await wire(call('list_registry_modules',{limit:101}),env)).body.error.code,-32602);
 assert.equal(visited.length,4);
});
test('browser MCP landing and machine-readable tool directory retain root JSON compatibility',async()=>{
 const root='https://mcp.goported.com/';
 const html=await handle(new Request(root,{headers:{Accept:'text/html'}}));
 assert.equal(html.status,200);assert.match(html.headers.get('Content-Type'),/text\/html/);assert.match(html.headers.get('Vary'),/Accept/);assert.match(await html.text(),/list_registry_modules/);
 const json=await (await handle(new Request(root))).json();assert.equal(json.status,'ok');assert.equal(json.tools,'/tools');
 const list=await (await handle(new Request(root+'tools'))).json();assert.equal(list.tools.length,json.toolCount);
 assert.ok(list.tools.some(t=>t.name==='list_package_dependencies'&&t.annotations.readOnlyHint));
});

test('new MCP tools integrate with the standalone API worker and public registry projection',async()=>{
 const {default:apiWorker}=await import('../../api/src/index.js');
 globalThis.fetch=async req=>{
   assert.equal(req.url,'https://registry.goported.com/v1/modules');
   assert.equal(req.headers.get('Authorization'),null);
   return Response.json({modules:[{path:'goported.com/alpha',source:'published-r2',internal:'not public'}]});
 };
 const env={API:{fetch:req=>apiWorker.fetch(req,{API_RATE_LIMIT:{limit:async()=>({success:true})}})}};
 const result=await wire(call('list_registry_modules',{query:'alpha',limit:1}),env,{Authorization:token});
 assert.equal(result.body.result.isError,false);
 assert.deepEqual(result.body.result.structuredContent,{source:'goported-registry',items:[{module:'goported.com/alpha',source:'published-r2',historicalSource:null}],total:1,limit:1,offset:0});
});
