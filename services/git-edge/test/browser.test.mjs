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

test('standalone module detail exposes real version, documentation and installation links',async()=>{
 const host='repository.goported.com'
 const root=await (await req('/',{headers:{accept:'text/html'}},host)).text()
 assert.match(root,/Discover Go modules/);assert.match(root,/Browse modules/)
 assert.match(root,/Page 1 of \d+/)
 const search=await (await req('/browse?q=express',{},host)).text()
 assert.match(search,/href="\/module\/goported.com\/express"/)
 assert.match(search,/Fast, unopinionated, minimalist web framework/)
 const details=await req('/module/goported.com/express',{},host)
 assert.equal(details.status,200)
 const body=await details.text()
 assert.match(body,/go get goported.com\/express@v0\.6\.0/)
 assert.match(body,/\/goported.com\/express\/@v\/v0\.6\.0\.mod/)
 assert.match(body,/https:\/\/goported.com\/lib\/express/)
 assert.match(body,/Public Go proxy history/)
 const pinned=await req('/module/goported.com/express?version=v0.2.0',{},host)
 assert.equal(pinned.status,200);assert.match(await pinned.text(),/go get goported.com\/express@v0\.2\.0/)
 assert.equal((await req('/module/goported.com/express?version=v99.0.0',{},host)).status,404)
 assert.equal((await req('/module/goported.com/not-real',{},host)).status,404)
 assert.equal((await req('/module/goported.com/express',{method:'POST',body:'x'},host)).status,405)
 for(const alias of ['git.goported.com','registry.goported.com','repositry.goported.com'])
   assert.equal((await req('/module/goported.com/express',{},alias)).status,404)
 assert.match(await (await req('/setup',{},host)).text(),/go env GOPROXY GOPRIVATE/)
 assert.match(await (await req('/browse?q=%3Cscript%3E',{},host)).text(),/&lt;script&gt;/)
 assert.match(await (await req('/browse?page=2',{},host)).text(),/Page 2 of \d+/)
 const raw=await req('/goported.com/express/@v/list',{},host)
 assert.equal(raw.headers.get('content-type'),'text/plain; charset=utf-8')
 assert.ok((await raw.text()).includes('v0.6.0'))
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
 assert.match(details,/class="active" aria-current="page">Code/)
 assert.match(details,/1 branch/)
 assert.match(details,/1 tag/)
 assert.match(details,/class="commit-strip"/)
 assert.match(details,/&lt;script&gt; unsafe commit/)
 assert.match(details,/<details class="code-menu" id="clone-panel"/)
 assert.match(details,/class="button primary code-summary">Code/)
 assert.match(details,/https:\/\/goported.com\/git#repo-express/)
 const commits=await (await req('/repo/express?view=commits')).text()
 assert.match(commits,/class="active" aria-current="page">Commits/)
 assert.doesNotMatch(commits,/class="commit-strip"/)
})

test('repository documentation, Markdown source and Go file lines have real controls',async()=>{
 const detail=await (await req('/repo/express')).text()
 assert.match(detail,/Fast, unopinionated, minimalist web framework/)
 assert.match(detail,/id="readme"/)
 assert.match(detail,/readme-body/)
 assert.match(detail,/href="#readme">README/)
 assert.match(detail,/History/)
 assert.match(detail,/class="file-icon folder"/)
 const preview=await (await req('/repo/express?view=file&path=README.md')).text()
 assert.match(preview,/aria-current="page">Preview/)
 assert.match(preview,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
 const source=await (await req('/repo/express?view=file&path=README.md&format=source')).text()
 assert.match(source,/aria-current="page">Source/)
 assert.match(source,/id="L1" href="#L1"/)
 assert.match(source,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
 const code=await (await req('/repo/express?view=file&path=src%2Fapp.go')).text()
 assert.match(code,/class="source"/)
 assert.equal((await req('/repo/express?format=invalid')).status,400)
})

test('release and contribution views are linked from the repository and keep source reads protected',async()=>{
 const page=await (await req('/repo/express')).text()
 assert.match(page,/data-repo-social="express"/)
 assert.match(page,/src="\/review\/social.js"/)
 assert.match(page,/view=releases/)
 assert.match(page,/view=insights/)
 const insights=await req('/repo/express?view=insights')
 assert.equal(insights.status,200);assert.match(await insights.text(),/Last 365 days/)
 const releases=await req('/repo/express?view=releases')
 assert.equal(releases.status,200);const body=await releases.text()
 assert.match(body,/go get goported.com\/express@v0.6.0/)
 assert.match(body,/Module ZIP/)
 assert.match(body,/Historical public Go proxy version/)
 assert.equal((await req('/repo/express?view=release-nope')).status,400)
})
