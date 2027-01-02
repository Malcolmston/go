import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import handler from '../src/index.js';

// Test against SQLite with the D1 prepared statement interface, not fake query matching.
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_contributions.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0002_dashboard.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0003_publication_guards.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0004_guard_nulls.sql',import.meta.url),'utf8'));
  let readBarrier=null;
  function synchronizeNextTwoLoads(){
    let count=0, release;
    const ready=new Promise(resolve=>{release=resolve;});
    readBarrier=async()=>{
      if(++count===2){readBarrier=null;release();}
      await ready;
    };
  }
  const D1 = { prepare(sql) { return {
    bind(...values) { return {
      async first(){
        const row=db.prepare(sql).get(...values) ?? null;
        if(readBarrier&&sql.startsWith('SELECT * FROM submissions WHERE kind=')) await readBarrier();
        return row;
      },
      async run(){
        const before=db.prepare('SELECT total_changes() AS n').get().n;
        db.prepare(sql).run(...values);
        // D1 metadata may count trigger writes; model that behavior instead of direct-row changes.
        return {meta:{changes:db.prepare('SELECT total_changes() AS n').get().n-before}};
      },
      async all(){ return {results:db.prepare(sql).all(...values)}; }
    }; }
  }; }};
  function token(id,scopes,expiresAt='2100-01-01T00:00:00.000Z',revokedAt=null) {
    const secret = 'gptd_'+randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO api_tokens VALUES (?,?,?,?,?)').run(createHash('sha256').update(secret).digest('hex'),id,JSON.stringify(scopes),expiresAt,revokedAt);
    return secret;
  }
  const owner = token('owner',['submissions:read','submissions:write']);
  const other = token('other',['submissions:read','submissions:write']);
  const reviewer = token('reviewer',['submissions:read','submissions:review']);
  async function call(method,path,secret,body,extraHeaders={}) {
    const headers={...(secret?{Authorization:'Bearer '+secret}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...extraHeaders};
    return handler.fetch(new Request('https://api.goported.com'+path,{method,headers, ...(body===undefined?{}:{body:JSON.stringify(body)})}),{DB:D1, API_RATE_LIMIT:{limit:async()=>({success:true})}, API_MUTATION_LIMIT:{limit:async()=>({success:true})}});
  }
  return {db,D1,owner,other,reviewer,token,call,synchronizeNextTwoLoads};
}
const pkg = {title:'Add package',package:'goported.com/example',summary:'A formatting library'};
const json = r => r.json();

test('health and OpenAPI are public while private routes and writes require tokens',async()=>{
  const {call,owner,token} = fixture();
  assert.equal((await json(await call('GET','/health'))).status,'ok');
  const spec = await json(await call('GET','/openapi.json'));
  assert.ok(spec.paths['/v1/fixes/{id}/review']);
  assert.equal((await call('GET','/v1/packages')).status,401);
  assert.equal((await call('POST','/v1/packages',null,pkg)).status,401);
  assert.deepEqual(await json(await call('GET','/v1/auth/me',owner)),{id:'owner',scopes:['submissions:read','submissions:write']});
  assert.equal((await call('GET','/v1/auth/me',token('expired',['submissions:read'],'2000-01-01'))).status,401);
  assert.equal((await call('GET','/v1/auth/me',token('revoked',['submissions:read'],'2100-01-01','2026-01-01'))).status,401);
  const ro = token('read-only',['submissions:read']);
  assert.equal((await call('POST','/v1/packages',ro,pkg)).status,403);
});
test('all four collections support full CRUD/search with private ownership, ETags and withdrawal',async()=>{
  const {call,owner,other,reviewer,db} = fixture();
  for (const kind of ['packages','versions','patches','fixes']) {
    const data = {...pkg,...(kind==='versions'?{version:'v1.2.3'}:{}),...(kind==='fixes'?{mode:'request',cveTags:['MYCVE-123'],issueURL:'https://github.com/acme/repo/issues/12'}:{})};
    const created = await call('POST','/v1/'+kind,owner,data);
    assert.equal(created.status,201);
    assert.equal(created.headers.get('ETag'),'"1"');
    const row = await json(created);
    assert.equal(row.state,'pending');
    const path = '/v1/'+kind+'/'+row.id;
    assert.equal((await call('GET',path,owner)).status,200);
    assert.equal((await call('GET',path,other)).status,404);
    assert.equal((await call('PATCH',path,other,{title:'Unauthorized'})).status,404);
    assert.equal((await json(await call('GET','/v1/'+kind,other))).total,0);
    assert.equal((await json(await call('GET','/v1/'+kind+'/search?q=formatting',owner))).total,1);
    assert.equal((await json(await call('GET','/v1/'+kind+'/search?q=%25',owner))).total,0);
    assert.equal((await json(await call('GET','/v1/'+kind+'?review=1',reviewer))).total,1);
    assert.equal((await call('GET','/v1/'+kind+'?review=1',owner)).status,403);
    const replace = await call('PUT',path,owner,{...data,title:'Replaced'},{'If-Match':'"1"'});
    assert.equal(replace.status,200);
    assert.equal((await json(replace)).title,'Replaced');
    assert.equal((await call('PATCH',path,owner,{summary:'Changed'},{'If-Match':'"1"'})).status,412);
    const patched = await json(await call('PATCH',path,owner,{summary:'Changed'},{'If-Match':'"2"'}));
    assert.equal(patched.summary,'Changed');
    assert.equal(patched.title,'Replaced');
    assert.equal(patched.revision,3);
    assert.equal((await call('DELETE',path,owner)).status,204);
    assert.equal((await call('DELETE',path,owner)).status,409);
    assert.equal((await json(await call('GET','/v1/'+kind,owner))).total,0);
    assert.equal((await json(await call('GET','/v1/'+kind+'?state=withdrawn',owner))).total,1);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM submission_audit').get().n,16);
});
test('approval is reviewer-only, terminal, and not self-review',async()=>{
  const {call,owner,reviewer,db,token} = fixture();
  const row=await json(await call('POST','/v1/packages',owner,pkg));
  const path='/v1/packages/'+row.id;
  assert.equal((await call('POST',path+'/review',owner,{state:'approved'})).status,403);
  const self=token('owner',['submissions:review']);
  assert.equal((await call('POST',path+'/review',self,{state:'approved'})).status,403);
  assert.equal((await call('POST',path+'/review',reviewer,{state:'rejected'})).status,400);
  assert.equal((await call('POST',path+'/review',reviewer,{state:'approved'})).status,200);
  assert.equal((await call('PATCH',path,owner,{title:'Late edit'})).status,409);
  assert.equal((await call('DELETE',path,owner)).status,409);
  assert.equal((await json(await call('GET',path,owner))).state,'approved');
  assert.equal(db.prepare('SELECT state FROM submission_audit ORDER BY audit_id DESC LIMIT 1').get().state,'approved');
});
test('rate limiting fails closed and handles over-limit requests',async()=>{
  const {D1,owner}=fixture();
  const request=()=>new Request('https://api.goported.com/v1/packages');
  assert.equal((await handler.fetch(request(),{DB:D1})).status,503);
  const blocked=await handler.fetch(request(),{DB:D1,API_RATE_LIMIT:{limit:async()=>({success:false})}});
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers.get('Retry-After'),'60');
  const post=new Request('https://api.goported.com/v1/packages',{method:'POST',headers:{Authorization:'Bearer '+owner,'Content-Type':'application/json'},body:JSON.stringify(pkg)});
  assert.equal((await handler.fetch(post,{DB:D1,API_RATE_LIMIT:{limit:async()=>({success:true})},API_MUTATION_LIMIT:{limit:async()=>({success:false})}})).status,429);
});
test('validation and method handling prevent state mutation and unsafe links',async()=>{
  const {call,owner,D1} = fixture();
  assert.equal((await call('POST','/v1/versions',owner,pkg)).status,400);
  assert.equal((await call('POST','/v1/packages',owner,{...pkg,state:'approved'})).status,400);
  assert.equal((await call('POST','/v1/fixes',owner,{...pkg,issueURL:'http://github.com/a/b/issues/1'})).status,400);
  assert.equal((await call('POST','/v1/fixes',owner,{...pkg,issueURL:'https://example.com/a/b/issues/1'})).status,400);
  assert.equal((await call('POST','/v1/packages',owner,{...pkg,sourceURL:'https://u:p@example.com'})).status,400);
  assert.equal((await call('POST','/v1/fixes',owner,{...pkg,summary:'a'.repeat(20000)})).status,413);
  assert.equal((await call('POST','/v1/fixes',owner,pkg,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await call('GET','/v1/packages/search',owner)).status,400);
  assert.equal((await call('GET','/v1/packages?limit=101',owner)).status,400);
  assert.equal((await call('POST','/v1/packages/search',owner,pkg)).status,405);
  assert.equal((await handler.fetch(new Request('https://api.goported.com/v1/packages'),{})).status,503);
});

test('CORS preflight permits only the GoPorted web origins',async()=>{
  const {call}=fixture();
  const good=await call('OPTIONS','/v1/packages',null,undefined,{Origin:'https://goported.com'});
  assert.equal(good.status,204);
  assert.equal(good.headers.get('Access-Control-Allow-Origin'),'https://goported.com');
  assert.equal((await call('OPTIONS','/v1/packages',null,undefined,{Origin:'https://elsewhere.test'})).status,403);
});

test('concurrent pending updates: only one conditional RETURNING mutation succeeds', async()=>{
  const {call,owner,db,synchronizeNextTwoLoads}=fixture();
  const row=await json(await call('POST','/v1/patches',owner,pkg));
  const path='/v1/patches/'+row.id;
  synchronizeNextTwoLoads();
  const results=await Promise.all([
    call('PATCH',path,owner,{title:'First update'}),
    call('PATCH',path,owner,{title:'Second update'})
  ]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await json(await call('GET',path,owner))).revision,2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM submission_audit').get().n,2);
});
test('dashboard authenticates, protects sessions, reviews immutable exact changes and independently queues publication',async()=>{
 const {db,D1,owner,reviewer,other,token}=fixture();
 const publisher=token('publisher',['submissions:read','submissions:publish']);
 const runner=token('runner',['submissions:run']);
 const base='a'.repeat(40),commit='b'.repeat(40);let current=base;
 const old='package example\n',next='package example\n// reviewed change\n';
 const repo={listRefs:async()=>({refs:[{name:'refs/heads/main',hash:current}]}),readTree:async({ref})=>({entries:[{name:'example.go',mode:'100644',hash:ref===base?'c'.repeat(40):'d'.repeat(40),size:Buffer.byteLength(ref===base?old:next)}]}),readFile:async({ref})=>new Blob([ref===base?old:next]),readCommit:async()=>({parents:[base]})};
 const env={DB:D1,HOSTED_GIT:{get:async()=>repo},API_RATE_LIMIT:{limit:async()=>({success:true})},API_MUTATION_LIMIT:{limit:async()=>({success:true})}};
 async function request(path,{method='GET',cookie,form,origin='https://api.goported.com',bearer,json}={}){
  return handler.fetch(new Request('https://api.goported.com'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),...(method==='POST'?{Origin:origin}:{}),...(form?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...(json?{'Content-Type':'application/json'}:{})},...(form?{body:new URLSearchParams(form).toString()}:json?{body:JSON.stringify(json)}:{})}),env)
 }
 async function login(credential){
  const res=await request('/dashboard/login',{method:'POST',form:{credential}});assert.equal(res.status,303);const c=res.headers.get('Set-Cookie');assert.match(c,/Secure; HttpOnly; SameSite=Strict/);assert.ok(!c.includes(credential));return c.split(';')[0]
 }
 assert.match(await (await request('/dashboard')).text(),/Sign in/);
 const own=await login(owner),rev=await login(reviewer),pub=await login(publisher),outsider=await login(other);
 assert.equal((await request('/dashboard/create',{method:'POST',cookie:own,origin:'https://other.test',form:{}})).status,403);
 assert.equal((await request('/dashboard/prepare',{method:'POST',cookie:own,form:{repository:'express',path:'example.go',operation:'edit'}})).status,200);
 const created=await request('/dashboard/create',{method:'POST',cookie:own,form:{repository:'express',path:'example.go',operation:'edit',base,title:'Test change',content:next}});
 assert.equal(created.status,303);const path=created.headers.get('Location'),id=path.split('/').at(-1);
 assert.equal((await request(path,{cookie:outsider})).status,404);
 assert.match(await (await request(path,{cookie:rev})).text(),/reviewed change/);
 assert.equal((await request(path+'/review',{method:'POST',cookie:own,form:{revision:'1',decision:'approved',note:''}})).status,403);
 assert.equal((await request('/v1/publication/'+id+'/claim',{method:'POST',bearer:runner,json:{}})).status,409);
 assert.equal((await request(path+'/review',{method:'POST',cookie:rev,form:{revision:'1',decision:'approved',note:'Reviewed'}})).status,303);
 assert.throws(()=>db.prepare('UPDATE code_proposals SET new_text=? WHERE id=?').run('tampered',id));
 assert.throws(()=>db.prepare("UPDATE code_proposals SET state='published',revision=revision+1 WHERE id=?").run(id));
 assert.throws(()=>db.prepare("UPDATE code_proposals SET state='queued',publisher_id='publisher',last_actor='publisher',revision=revision+1 WHERE id=?").run(id));
 assert.equal((await request(path+'/queue',{method:'POST',cookie:rev,form:{revision:'2',note:'tests'}})).status,403);
 current=commit;assert.equal((await request(path+'/queue',{method:'POST',cookie:pub,form:{revision:'2',note:'reviewed validation'}})).status,409);
 current=base;assert.equal((await request(path+'/queue',{method:'POST',cookie:pub,form:{revision:'2',note:'reviewed validation'}})).status,303);
 const claim=await request('/v1/publication/'+id+'/claim',{method:'POST',bearer:runner,json:{}});assert.equal(claim.status,200);assert.equal((await claim.json()).newText,next);
 assert.equal((await request('/v1/publication/'+id+'/claim',{method:'POST',bearer:runner,json:{}})).status,409);
 assert.equal((await request('/v1/publication/'+id+'/complete',{method:'POST',bearer:runner,json:{commit}})).status,409);
 current=commit;assert.equal((await request('/v1/publication/'+id+'/complete',{method:'POST',bearer:runner,json:{commit}})).status,200);
 assert.equal(db.prepare('SELECT state FROM code_proposals WHERE id=?').get(id).state,'published');
 assert.equal(db.prepare('SELECT count(*) AS count FROM code_proposal_audit WHERE proposal_id=?').get(id).count,5);
 assert.equal((await request('/dashboard/logout',{method:'POST',cookie:own,form:{}})).status,303);
 assert.match(await (await request('/dashboard',{cookie:own})).text(),/Sign in/);
});

test('API landing only serves HTML to explicit browser requests',async()=>{
 const {call}=fixture();
 const browser=await call('GET','/',null,undefined,{Accept:'text/html'});
 assert.equal(browser.status,200);assert.match(browser.headers.get('content-type'),/text\/html/);
 assert.equal(browser.headers.get('vary'),'Accept');
 assert.match(await browser.text(),/GoPorted API/);
 const standard=await call('GET','/',null,undefined,{Accept:'application/json'});
 assert.equal((await standard.json()).service,'goported-api');
 const health=await call('GET','/health',null,undefined,{Accept:'text/html'});
 assert.equal((await health.json()).status,'ok');
 const rejected=await call('GET','/',null,undefined,{Accept:'text/html;q=0'});
 assert.equal((await rejected.json()).service,'goported-api');
});
