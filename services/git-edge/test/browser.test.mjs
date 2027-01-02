import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src.mjs'
const hash='a'.repeat(40)
const calls=[]
const repo={
 listRefs:async()=>({head:{target:'refs/heads/main',hash},refs:[{name:'refs/heads/main',shortName:'main',kind:'branch',hash},{name:'refs/tags/v1.0.0',shortName:'v1.0.0',kind:'tag',hash}]}),
 readTree:async({ref,path})=>{assert.equal(ref,hash);return ({entries:path==='src'?[{name:'app.go',type:'blob',mode:'100644',size:19,hash}]:[{name:'src',type:'tree',mode:'40000',hash},{name:'README.md',type:'blob',mode:'100644',size:19,hash},{name:'big.bin',type:'blob',mode:'100644',size:999999,hash},{name:'<script>',type:'blob',mode:'100644',size:12,hash},{name:'nested',type:'gitlink',mode:'160000',hash}]})},
 readFile:async opts=>{calls.push(opts);return new Blob(['<script>alert(1)</script>'])},
 log:async({ref})=>{assert.equal(ref,hash);return [{hash,message:'<script> unsafe commit',author:{name:'<img>'},authoredAt:1700000000}]}
}
const env={HOSTED_GIT:{get:async name=>{assert.equal(name,'express');return repo}},ARTIFACTS:{get:async()=>null},RATE_LIMITER:{limit:async()=>({success:true})},HOSTED_RATE_LIMITER:{limit:async()=>({success:true})}}
const req=(path,init={},host='git.goported.com')=>worker.fetch(new Request('https://'+host+path,{...init,headers:{'cf-connecting-ip':'127.0.0.1',...init.headers}}),env)
test('public repository browser, search, references, tree, and source are server-rendered and escaped',async()=>{
 const root=await req('/',{headers:{accept:'text/html'}})
 assert.equal(root.status,200);assert.match(root.headers.get('content-security-policy'),/default-src 'none'/)
 assert.match(await root.text(),/106 of 106 repositories/)
 const search=await (await req('/?q=express')).text()
 assert.match(search,/1 of 106 repositories/);assert.match(search,/\/repo\/express/)
 const detail=await (await req('/repo/express')).text()
 assert.match(detail,/README.md/);assert.match(detail,/submodule/);assert.match(detail,/&lt;script&gt;/);assert.doesNotMatch(detail,/<script>/)
 assert.match(detail,/https:\/\/git.goported.com\/express.git/)
 const source=await (await req('/repo/express?view=file&path=README.md')).text()
 assert.match(source,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(source,/<script>/)
 const nested=await (await req('/repo/express?path=src')).text();assert.match(nested,/app.go/);assert.match(nested,/Parent directory/)
 const log=await (await req('/repo/express?view=commits')).text();assert.match(log,/&lt;script&gt; unsafe commit/);assert.match(log,/&lt;img&gt;/)
 assert.match(await (await req('/repo/express?view=refs')).text(),/v1.0.0/)
 const before=calls.length
 assert.match(await (await req('/repo/express?view=file&path=big.bin')).text(),/not available for text preview/);assert.equal(calls.length,before)
})
test('browser routes fail closed and leave registry APIs intact',async()=>{
 assert.equal((await req('/repo/not-imported')).status,404)
 assert.equal((await req('/repo/express?path=..%2Fsecret')).status,400)
 assert.equal((await req('/repo/express?ref=%3Cscript%3E')).status,400)
 assert.equal((await req('/repo/express',{method:'POST',body:'edit'})).status,405)
 assert.equal((await req('/repo/express',{method:'DELETE'})).status,405)
 assert.equal((await req('/repo/express',{},'registry.goported.com')).status,404)
 assert.equal((await req('/contribute')).status,200)
 assert.equal((await (await req('/health')).json()).readOnly,true)
 assert.match((await req('/')).headers.get('content-type'),/application\/json/)
 const head=await req('/repo/express',{method:'HEAD'});assert.equal(await head.text(),'')
})


test('repository landing is scoped to its hostname and keeps machine clients intact',async()=>{
 const host='repository.goported.com'
 const nav=await req('/',{headers:{accept:'text/html,application/xhtml+xml'}},host)
 assert.equal(nav.status,200);assert.match(nav.headers.get('content-type'),/text\/html/)
 assert.equal(nav.headers.get('vary'),'Accept')
 assert.match(await nav.text(),/Go Repository/)
 const search=await (await req('/browse?q=express',{},host)).text()
 assert.match(search,/goported.com\/express/);assert.match(search,/of \d+ modules/)
 const api=await req('/',{headers:{accept:'application/json'}},host)
 assert.equal(api.status,200);assert.equal((await api.json()).readOnly,true)
 assert.match((await req('/',{headers:{accept:'text/html;q=0'}},host)).headers.get('content-type'),/application\/json/)
 for(const alias of ['registry.goported.com','repositry.goported.com']){
   assert.match((await req('/',{headers:{accept:'text/html'}},alias)).headers.get('content-type'),/application\/json/)
 }
 assert.match(await (await req('/browse?q=express')).text(),/1 of 106 repositories/)
})

test('dashboard and project chrome expose real repository navigation',async()=>{
 const catalog=await (await req('/?q=goported.com%2Fexpress',{headers:{accept:'text/html'}})).text()
 assert.match(catalog,/1 of 106 repositories/)
 assert.match(catalog,/aria-label="Primary"/)
 assert.match(catalog,/class="repo-row|class="row repo-row"/)
 assert.match(catalog,/\/browse" method="get"/)
 for(const section of ['issues','pulls','stacks']) assert.match(catalog,new RegExp('/review/express/'+section))
 const details=await (await req('/repo/express')).text()
 assert.match(details,/aria-label="Repository views"/)
 assert.match(details,/class="active" aria-current="page">Files/)
 assert.match(details,/1 branch/)
 assert.match(details,/1 tag/)
 assert.match(details,/class="commit-strip"/)
 assert.match(details,/&lt;script&gt; unsafe commit/)
 assert.match(details,/class="button primary" href="#clone-panel"/)
 assert.match(details,/https:\/\/goported.com\/git#repo-express/)
 const commits=await (await req('/repo/express?view=commits')).text()
 assert.match(commits,/class="active" aria-current="page">Commits/)
 assert.doesNotMatch(commits,/class="commit-strip"/)
})
