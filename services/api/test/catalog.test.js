import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../src/index.js';
import {readCatalog} from '../src/catalog.js';
const pkg={id:'goported.com/express',importPath:'goported.com/express',name:'express',library:'express',synopsis:'HTTP framework',symbolCount:10};
const lib={id:'express',name:'Express',packageCount:1,symbolCount:10,parityAfter:'100%'};
const doc={id:'express.Router',name:'Router',kind:'type',packageImportPath:pkg.id,library:'express',signature:'type Router struct',doc:'The HTTP router',anchor:'Router',score:3};
const url=path=>new URL('https://api.goported.com/v1/catalog/'+path);

function mock(root,data,inspect=()=>{}){
  return async request=>{
    assert.equal(request.url,'https://goported.com/api/graphql');
    assert.equal(request.redirect,'manual');
    assert.deepEqual([...request.headers.keys()].sort(),['accept','content-type']);
    assert.equal(request.method,'POST'); assert.ok(request.signal);
    inspect(await request.json());
    return Response.json({data:{[root]:data}});
  };
}
test('catalog: fixed GraphQL query documents and safe variable forwarding',async()=>{
  assert.deepEqual((await readCatalog(url('libraries'),mock('libraries',[lib],sent=>{assert.match(sent.query,/^query CatalogLibraries/);assert.deepEqual(sent.variables,{});}))).items,[lib]);
  const q='Router") { unrelated';
  const found=await readCatalog(url('packages?library=express&q='+encodeURIComponent(q)+'&limit=3'),mock('packages',[pkg],sent=>{
    assert.match(sent.query,/^query CatalogPackages/);
    assert.ok(!sent.query.includes(q));
    assert.deepEqual(sent.variables,{library:'express',q,first:3});
  }));
  assert.deepEqual(found,{items:[pkg],total:1,limit:3});
  assert.deepEqual(await readCatalog(url('package?id=goported.com%2Fexpress'),mock('package',pkg,sent=>assert.deepEqual(sent.variables,{id:pkg.id}))),pkg);
  const docs=await readCatalog(url('docs?q=Router'),mock('search',[{...doc,doc:'x'.repeat(700),private:'private field',source:'source code'}]));
  assert.equal(docs.items[0].doc.length,600);assert.equal(docs.items[0].source,undefined);assert.equal(docs.items[0].private,undefined);
});

test('catalog: validation, upstream failure, size caps and not-found responses',async()=>{
  const noFetch=()=>{throw Error('should not fetch');};
  for(const path of ['libraries?url=https://evil.example','packages?limit=101','packages?q=x&q=y','packages?library=!','package?id=../x','docs','docs?limit=51&q=x','packages?q='+ 'x'.repeat(241)])
    await assert.rejects(readCatalog(url(path),noFetch),{status:400});
  await assert.rejects(readCatalog(url('package?id=goported.com%2Fmissing'),mock('package',null)),{status:404});
  await assert.rejects(readCatalog(url('libraries'),async()=>new Response('failure',{status:503})),{status:502});
  await assert.rejects(readCatalog(url('libraries'),async()=>Response.json({errors:[{message:'private message'}]})),{status:502});
  await assert.rejects(readCatalog(url('libraries'),async()=>Response.json({data:{libraries:[{...lib,name:'x'.repeat(600*1024)}]}})),{status:502});
  await assert.rejects(readCatalog(url('libraries'),async()=>Response.json({data:{libraries:[{id:1}]}})),{status:502});
});

test('catalog: public routes need no D1 or token, retain rate limiting and CORS',async()=>{
  const saved=globalThis.fetch;
  const upstream=mock('libraries',[lib]);
  globalThis.fetch=function(request){
    assert.equal(this,globalThis,'Workers fetch receiver must not be detached');
    return upstream(request);
  };
  const url='https://api.goported.com/v1/catalog/libraries';
  const env={API_RATE_LIMIT:{limit:async()=>({success:true})}};
  try{
    const result=await handler.fetch(new Request(url,{headers:{Origin:'https://client.example',Authorization:'Bearer not-forwarded'}}),env);
    assert.equal(result.status,200);
    assert.equal(result.headers.get('Access-Control-Allow-Origin'),'*');
    assert.deepEqual((await result.json()).items,[lib]);
    assert.equal((await handler.fetch(new Request(url),{})).status,503);
    assert.equal((await handler.fetch(new Request(url,{method:'POST'}),env)).status,405);
    assert.equal((await handler.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:'https://client.example'}}),env)).status,204);
  }finally{globalThis.fetch=saved;}
});

test('expanded catalog exposes paginated dependencies, including reverse relationships',async()=>{
  const refs=[{id:'z',importPath:'goported.com/z',private:'hidden'},{id:'a',importPath:'goported.com/a'}];
  for(const direction of ['imports','importedBy']){
    const out=await readCatalog(url('dependencies?id='+encodeURIComponent(pkg.id)+'&direction='+direction+'&limit=1&offset=1'),mock('package',{id:pkg.id,[direction]:refs},sent=>{
      assert.match(sent.query,direction==='imports'?/CatalogImports/:/CatalogImportedBy/);
      assert.deepEqual(sent.variables,{id:pkg.id});
    }));
    assert.deepEqual(out,{id:pkg.id,direction,items:[{id:'z',importPath:'goported.com/z'}],total:2,limit:1,offset:1});
  }
});
test('expanded catalog projects Git and registry metadata from fixed public endpoints',async()=>{
  const upstream=async request=>{
    assert.equal(request.redirect,'manual');assert.equal(request.method,'GET');assert.equal(request.headers.get('Authorization'),null);
    const a={name:'alpha',modules:['goported.com/alpha','goported.com/alpha/v2','external.com/alpha'],private:'hidden',gitUrl:'https://example.com/private'};
    const b={name:'beta',source:'hosted-git'};
    switch(request.url){
      case 'https://git.goported.com/v1/repositories':return Response.json({repositories:[b,a]});
      case 'https://git.goported.com/v1/repositories/alpha':return Response.json(a);
      case 'https://registry.goported.com/v1/modules':return Response.json({modules:[{path:'goported.com/alpha',source:'published-r2',historicalSource:'public-go-proxy',private:'hidden'},{path:'goported.com/beta',source:'public-go-proxy'}]});
      case 'https://registry.goported.com/goported.com/alpha/@v/list':return new Response('v1.0.0\nv1.1.0\n');
      case 'https://registry.goported.com/goported.com/alpha/@latest':return Response.json({Version:'v1.1.0',Time:'2027-01-01T00:00:00Z',Origin:{private:'hidden'}});
      default:assert.fail('unexpected upstream');
    }
  };
  const repos=await readCatalog(url('repositories?limit=1&offset=1'),upstream);
  assert.deepEqual(repos.items,[{name:'beta',description:null,gitUrl:'https://git.goported.com/beta.git',modules:[],source:'hosted-git'}]);assert.equal(repos.total,2);
  const repo=await readCatalog(url('repository?name=alpha'),upstream);
  assert.deepEqual(repo.modules,['goported.com/alpha','goported.com/alpha/v2']);assert.equal(repo.gitUrl,'https://git.goported.com/alpha.git');assert.equal(repo.private,undefined);
  const modules=await readCatalog(url('modules?q=alpha'),upstream);
  assert.deepEqual(modules.items,[{module:'goported.com/alpha',source:'published-r2',historicalSource:'public-go-proxy'}]);
  assert.deepEqual((await readCatalog(url('versions?module=goported.com/alpha&offset=1'),upstream)).items,['v1.1.0']);
  assert.deepEqual(await readCatalog(url('latest?module=goported.com/alpha'),upstream),{module:'goported.com/alpha',version:'v1.1.0',versionTime:'2027-01-01T00:00:00Z',source:'goported-registry'});
});
test('expanded catalog rejects invalid parameters and untrusted upstream data',async()=>{
  const never=()=>assert.fail('invalid query must not fetch');
  for(const path of ['repositories?offset=-1','repositories?limit=101','modules?offset=10001','repository?name=../alpha','repository?name=alpha&name=beta','versions?module=external.com/alpha','latest?module=goported.com/alpha/v1','dependencies?id=alpha&direction=both'])
    await assert.rejects(readCatalog(url(path),never),{status:400});
  await assert.rejects(readCatalog(url('repository?name=alpha'),async()=>Response.json({name:'beta'})),{status:502});
  await assert.rejects(readCatalog(url('modules'),async()=>Response.json({modules:[{path:'external.com/alpha',source:'published-r2'}]})),{status:502});
  await assert.rejects(readCatalog(url('latest?module=goported.com/alpha'),async()=>Response.json({Version:'v2.0.0',Time:'2027-01-01'})),{status:502});
  await assert.rejects(readCatalog(url('versions?module=goported.com/alpha'),async()=>new Response('v1.0.0\nv1.0.0')), {status:502});
  await assert.rejects(readCatalog(url('repository?name=unknown'),async()=>new Response('private',{status:404})),{status:404});
});
