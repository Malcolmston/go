import metadata from './repository-catalog.json' with {type:'json'}
import {portalServiceCss, portalHeader, portalCrumb} from '../shared/portal-theme.mjs'

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const modulePath=/^goported\.com\/[a-z0-9][a-z0-9_-]{0,62}(?:\/v[0-9]+)?$/
const PAGE_SIZE=30
const css=`
*{box-sizing:border-box}
html{scroll-behavior:smooth}a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
h1,h2,h3,p{margin-top:0}p{color:var(--fg-muted)}h1{margin-bottom:12px}h2{font-size:19px;margin-bottom:12px}h3{font-size:15px}
.repo-nav{display:flex;align-items:center;gap:24px;border-bottom:1px solid var(--edge);margin-bottom:25px;flex-wrap:wrap}
.repo-nav a{padding:0 2px 10px;color:var(--fg-muted);font-size:14px;font-weight:600;border-bottom:2px solid transparent}
.repo-nav a[aria-current=page]{border-color:var(--accent);color:var(--fg)}
.repo-nav .doc-link{margin-left:auto}
.hero{padding:40px clamp(20px,4vw,52px) 36px;margin-bottom:30px;background:linear-gradient(118deg,var(--glass),var(--bg-2));border:1px solid var(--edge);border-top:3px solid var(--accent);border-radius:14px}
.hero h1{font-size:clamp(2rem,4vw,2.65rem)!important;letter-spacing:-.045em;margin-bottom:10px}
.hero p{font-size:16px;max-width:65ch;margin-bottom:24px}
.searchform{display:flex;align-items:stretch;max-width:850px;gap:8px}
.searchform input{min-width:0;flex:1;background:var(--bg);color:var(--fg);border:1px solid var(--edge-2);border-radius:8px;padding:12px 15px;font:inherit}
button,.btn{background:var(--glass-2);color:var(--fg);border:1px solid var(--edge);border-radius:7px;display:inline-flex;align-items:center;justify-content:center;padding:9px 14px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;white-space:normal}
button.primary,.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--portal-primary-text);font-weight:700}
.searchform button{padding:12px 22px}
.visually-hidden{position:absolute;height:1px;width:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.doc-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(225px,295px);gap:30px;align-items:start}
.catalog-head{display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:11px}
.catalog-head h2{margin-bottom:0}.catalog-count,.small{font-size:13px;color:var(--fg-muted)}
.results{border-top:1px solid var(--edge);margin:0}
.result{padding:20px 2px;border-bottom:1px solid var(--edge);display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:6px 14px}
.result h3{margin:0;font-size:18px;word-break:break-word;font-weight:650}
.result .module-link{color:var(--link);font-family:var(--mono);font-size:15px;font-weight:600}
.result .description{margin:5px 0 3px;font-size:14px;color:var(--fg)}
.result .meta{display:flex;gap:7px 12px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--fg-muted)}
.result .version{text-align:right;align-self:start;display:grid;justify-items:end;gap:4px}
.version-value{font-family:var(--mono);font-size:12px;border-radius:5px;background:var(--glass-2);border:1px solid var(--edge);padding:3px 8px;color:var(--fg)}
aside.side{display:grid;gap:16px;min-width:0}
.panel{padding:19px;background:var(--glass);border:1px solid var(--edge);border-radius:10px;min-width:0}
.panel h2{font-size:16px;letter-spacing:-.02em;margin-bottom:10px}
.panel p{font-size:14px;margin-bottom:12px}
.panel ul{padding:0;margin:0;list-style:none}.panel li+li{margin-top:10px}
pre,.command{font:13px/1.65 var(--mono);color:var(--fg);border:1px solid var(--edge);background:var(--code-bg,var(--bg));border-radius:7px;padding:13px 14px;overflow-x:auto;max-width:100%;margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}
code{font-family:var(--mono);overflow-wrap:anywhere}
.catalog-actions,.pagination,.link-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.pagination{justify-content:flex-end;margin:17px 0 22px}
.pagination span{color:var(--fg-muted);font-size:13px}.pagination a{border:1px solid var(--edge);border-radius:6px;padding:6px 10px}
.detail-header{padding-bottom:21px;border-bottom:1px solid var(--edge);margin-bottom:24px}
.detail-header h1{font-family:var(--mono);font-size:clamp(1.48rem,3vw,2.1rem)!important;overflow-wrap:anywhere;line-height:1.35}
.detail-header .lead{font-size:16px;margin-bottom:16px}
.detail-summary{display:flex;flex-wrap:wrap;gap:9px 20px;align-items:center;color:var(--fg-muted);font-size:13px}
.detail-summary strong{color:var(--fg);font-weight:650}
.doc-content section{margin:0 0 30px;scroll-margin-top:18px}
.doc-content section>h2{font-size:21px;border-bottom:1px solid var(--edge);padding-bottom:10px;margin:0 0 16px}
.detail-links{display:grid;gap:10px}
.detail-links a{display:flex;gap:8px;align-items:center;font-size:14px}
.version-list{padding:0;margin:0;list-style:none;border:1px solid var(--edge);border-radius:8px;overflow:hidden}
.version-list li{padding:13px 15px;border-bottom:1px solid var(--edge);display:flex;gap:10px 16px;flex-wrap:wrap;align-items:baseline;justify-content:space-between}
.version-list li:last-child{border:0}
.version-list .v-name{font:600 14px var(--mono);color:var(--fg)}
.version-list .v-links{display:flex;gap:14px;flex-wrap:wrap;font-size:13px}
.notice{border-left:3px solid var(--accent);background:var(--glass);padding:14px 16px;border-radius:4px;color:var(--fg-muted)}
.setup-content{max-width:800px}.setup-content section{margin:0 0 30px}.setup-content h2{border-bottom:1px solid var(--edge);padding-bottom:10px}
footer{margin-top:38px;border-top:1px solid var(--edge);padding-top:16px;font-size:12px;color:var(--fg-muted)}
@media(max-width:1100px){.doc-grid{grid-template-columns:minmax(0,1fr) minmax(205px,245px);gap:22px}}
@media(max-width:850px){.doc-grid{grid-template-columns:minmax(0,1fr)}.hero{padding:27px 20px}.repo-nav{gap:15px}.repo-nav .doc-link{margin-left:0}}
@media(max-width:430px){.hero{padding:23px 15px;margin-bottom:22px}.searchform button{padding:10px 12px}.searchform input{padding:10px;width:100%;font-size:14px}.result{grid-template-columns:minmax(0,1fr);padding:16px 0}.result .version{grid-row:2;justify-items:start;display:flex;align-items:center;text-align:left}.result h3 .module-link{font-size:14px}.result .meta{grid-row:3}.catalog-count{font-size:12px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`
const info = m=>Object.hasOwn(metadata,m.path.split('/')[1])?metadata[m.path.split('/')[1]]:{}
const route=m=>'/module/'+m.path
const docLink=m=>'https://goported.com/lib/'+encodeURIComponent(m.path.split('/')[1])
const moduleTools=m=>info(m).tool?'Command':info(m).name?'Library':'Module'
const versionSource=source=>source==='published-r2'?'Published through GoPorted':'Public Go proxy history'
const safeVersion=v=>String(v).replace(/[A-Z]/g,c=>'!'+c.toLowerCase())
const proxy='https://repository.goported.com'
const install=(m,v)=>'GOPROXY='+proxy+',https://proxy.golang.org,direct '+(info(m).tool?'go install':'go get')+' '+m.path+'@'+v
const pageNum=(u,total,size=PAGE_SIZE)=>Math.min(Math.max(1,Math.ceil(total/size)),/^\d{1,5}$/.test(u.searchParams.get('page')||'')?Math.max(1,Number(u.searchParams.get('page'))):1)
function paginate(url,page,total,size,anchor=''){
 const count=Math.max(1,Math.ceil(total/size))
 if(count<=1)return ''
 const link=n=>{const p=new URLSearchParams(url.search);if(n===1)p.delete('page');else p.set('page',String(n));return e(url.pathname+(p.size?'?'+p:'')+anchor)}
 return '<nav class="pagination" aria-label="Pagination">'+(page>1?'<a rel="prev" href="'+link(page-1)+'">Previous</a>':'')+'<span>Page '+page+' of '+count+'</span>'+(page<count?'<a rel="next" href="'+link(page+1)+'">Next</a>':'')+'</nav>'
}
function shell(title,body,active='modules',status=200){
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(title)+' · GoPorted</title><style>'+portalServiceCss+css+'</style></head><body class="portal-service">'+portalHeader('repository','<a href="/v1/modules">Module index (JSON)</a>')+'<main class="portal-service-main" id="service-main">'+portalCrumb('repository',title==='Go Repository'?'':title)+'<nav class="repo-nav" aria-label="Repository navigation"><a href="/browse"'+(active==='modules'?' aria-current="page"':'')+'>Modules</a><a href="/setup"'+(active==='setup'?' aria-current="page"':'')+'>Setup</a><a class="doc-link" href="https://goported.com/repository">Package &amp; symbol search</a></nav>'+body+'<footer>GoPorted · Go module registry</footer></main></body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','vary':'Accept','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}})
}
function searchForm(q){
 return '<form class="searchform" action="/browse" method="get" role="search"><label class="visually-hidden" for="q">Search Go modules</label><input id="q" name="q" type="search" value="'+e(q)+'" placeholder="Search import paths, modules and keywords" maxlength="80"><button class="primary" type="submit">Search</button></form>'
}
function landing(list,url) {
 const q=(url.searchParams.get('q')||'').slice(0,80), filter=q.trim().toLowerCase()
 const score=m=>{
   if(!filter)return 1
   const id=m.path.split('/')[1], a=info(m)
   if(m.path.toLowerCase()===filter||id===filter)return 4
   if(m.path.toLowerCase().includes(filter)||a.name?.toLowerCase().includes(filter))return 3
   const all=[a.summary,a.description,a.ecosystem,...(a.keywords||[])].join(' ').toLowerCase()
   return all.includes(filter)?1:0
 }
 const matches=list.map(m=>({m,score:score(m)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.m.path.localeCompare(b.m.path)).map(x=>x.m)
 const page=pageNum(url,matches.length), start=(page-1)*PAGE_SIZE
 const rows=matches.slice(start,start+PAGE_SIZE).map(m=>{
   const a=info(m)
   return '<article class="result"><div><h3><a class="module-link" href="'+e(route(m))+'">'+e(m.path)+'</a></h3><p class="description">'+e(a.summary||m.description||'GoPorted module')+'</p><div class="meta"><span>'+e(moduleTools(m))+'</span>'+(a.ecosystem?'<span>· '+e(a.ecosystem)+' port</span>':'')+'<span>· '+m.versions.length+' '+(m.versions.length===1?'version':'versions')+'</span><a href="'+e(route(m))+'#versions">Versions</a>'+(m.hosted?'<a href="https://git.goported.com/repo/'+e(m.path.split('/')[1])+'">Source</a>':'')+'</div></div><div class="version">'+(m.latest?'<a class="version-value" href="'+e(route(m))+'">'+e(m.latest)+'</a><span class="small">Latest</span>':'<span class="small">No releases yet</span>')+'</div></article>'
 }).join('')
 const available=list.filter(m=>m.latest).length
 const example=list.find(m=>m.path==='goported.com/express'&&m.latest)||list.find(m=>m.latest)
 return shell('Go Repository','<section class="hero"><h1>Discover Go modules.</h1><p>Find libraries and command-line tools ported to Go. Explore their import paths, published versions and installation instructions.</p>'+searchForm(q)+'</section><div class="doc-grid"><section><div class="catalog-head"><h2>'+ (filter?'Search results':'Browse modules')+'</h2><span class="catalog-count">'+matches.length+' of '+list.length+' modules'+(filter?' · <a href="/browse">Clear search</a>':'')+'</span></div><div class="results">'+(rows||'<div class="notice">No modules match your search. Try an import path, library name or keyword.</div>')+'</div>'+paginate(url,page,matches.length,PAGE_SIZE)+'</section><aside class="side"><section class="panel"><h2>GoPorted registry</h2><p><strong>'+list.length+'</strong> indexed modules · <strong>'+available+'</strong> with available versions</p><p>Browse versioned packages without changing your Go import paths.</p><a href="/setup">Set up the Go module proxy</a></section><section class="panel"><h2>Install a module</h2><p>Run from your Go project:</p><pre>go get '+e(example?.path||'goported.com/<module>')+'@latest</pre><a class="btn" href="/setup">Installation guide</a></section><section class="panel"><h2>Resources</h2><ul><li><a href="https://goported.com/repository">Search package symbols</a></li><li><a href="https://git.goported.com/">Browse source repositories</a></li><li><a href="/v1/modules">Module index (JSON)</a></li><li><a href="/health">Registry health</a></li></ul></section></aside></div>')
}
function detail(m,url) {
 const a=info(m), page=pageNum(url,m.versions.length,40), start=(page-1)*40
 const requested=url.searchParams.get('version'), selected=requested??m.latest
 if(requested!==null&&!m.versions.some(v=>v.version===requested))
  return shell('Version not found','<h1>Version not found</h1><p>The requested version is not indexed for '+e(m.path)+'.</p><a class="btn primary" href="'+e(route(m))+'#versions">Browse available versions</a>','modules',404)
 const source='https://git.goported.com/repo/'+encodeURIComponent(m.path.split('/')[1])
 const versions=m.versions.slice(start,start+40).map(v=>{
  const path='/'+m.path+'/@v/'+safeVersion(v.version)
  return '<li><div><div class="v-name"><a href="'+e(route(m)+'?version='+encodeURIComponent(v.version))+'#installation"'+(v.version===selected?' aria-current="true"':'')+'>'+e(v.version)+'</a>'+(v.version===m.latest?' <span class="small">· Latest</span>':'')+(v.version===selected?' <span class="small">· Selected</span>':'')+'</div><span class="small">'+e(versionSource(v.source))+'</span></div><div class="v-links"><a href="'+e(path+'.info')+'">Metadata</a><a href="'+e(path+'.mod')+'">go.mod</a><a href="'+e(path+'.zip')+'">ZIP</a></div></li>'
 }).join('')
 return shell(m.path,'<header class="detail-header"><div class="small"><a href="/browse">All modules</a> / '+e(moduleTools(m))+'</div><h1>'+e(m.path)+'</h1><p class="lead">'+e(a.summary||m.description||'GoPorted module')+'</p><div class="detail-summary"><span>Latest: <strong>'+e(m.latest||'No releases yet')+'</strong></span><span>'+m.versions.length+' published '+(m.versions.length===1?'version':'versions')+'</span>'+(a.ecosystem?'<span>Origin: <strong>'+e(a.ecosystem)+'</strong></span>':'')+(m.hosted?'<a href="'+e(source)+'">Source repository</a>':'')+'</div></header><div class="doc-grid"><div class="doc-content"><section id="overview"><h2>Overview</h2><p>'+e(a.description||a.summary||m.description||'This module is indexed in the GoPorted registry.')+'</p>'+(a.name?'<div class="link-row"><a class="btn primary" href="'+e(docLink(m))+'">Library documentation</a><a class="btn" href="https://goported.com/repository#module-'+e(m.path.split('/')[1])+'">Package &amp; symbol search</a></div>':'')+'</section><section id="installation"><h2>Installation</h2>'+(selected?'<p>Install <strong>'+e(selected)+'</strong> from your Go project directory.</p><pre>'+e(install(m,selected))+'</pre><p class="small"><a href="#versions">Choose another version</a> · <a href="/setup">Configure your module proxy</a>.</p>':'<div class="notice">No released versions are currently indexed. Installation will be available when a version is published.</div>')+'</section><section id="versions"><h2>Versions</h2>'+(versions?'<ul class="version-list">'+versions+'</ul>'+paginate(url,page,m.versions.length,40,'#versions'):'<p>No versioned artifacts are currently available.</p>')+(m.versions.length?'<p class="small"><a href="/'+e(m.path)+'/@v/list">Raw Go proxy version list</a></p>':'')+'</section></div><aside class="side"><section class="panel"><h2>On this page</h2><nav class="detail-links" aria-label="On this page"><a href="#overview">Overview</a><a href="#installation">Installation</a><a href="#versions">Versions</a></nav></section><section class="panel"><h2>Module details</h2><p class="small">Import path</p><pre>'+e(m.path)+'</pre>'+(m.hosted?'<p><a href="'+e(source)+'">Git repository</a></p>':m.snapshot?'<p class="small">Clone source</p><pre>git clone https://git.goported.com/'+e(m.path.split('/')[1])+'.git</pre>':'')+(a.name?'<p><a href="'+e(docLink(m))+'">GoPorted library page</a></p>':'')+(m.latest?'<p><a href="/'+e(m.path)+'/@latest">Latest version metadata</a></p>':'')+'</section></aside></div>')
}
function setup(list) {
 const example=list.find(m=>m.path==='goported.com/express'&&m.latest)||list.find(m=>m.latest)
 return shell('Proxy setup','<div class="setup-content"><h1>Set up your Go module proxy</h1><p>Use the standard Go toolchain to install versioned GoPorted modules. Keep <code>goported.com</code> in your imports.</p><section><h2>Check your current settings</h2><p>If you use private modules, preserve your organization’s proxy and privacy settings.</p><pre>go env GOPROXY GOPRIVATE</pre></section><section><h2>Try a module download</h2>'+(example?'<pre>'+e('GOPROXY='+proxy+' go mod download '+example.path+'@'+example.latest)+'</pre><p>Run this in a Bash or Zsh shell. It does not change saved settings.</p>':'<p>Choose a module after a release becomes available.</p>')+'</section><section><h2>Set a default proxy (optional)</h2><pre>go env -w GOPROXY='+e(proxy)+',https://proxy.golang.org,direct\ngo env GOPROXY</pre><p>The Go toolchain tries the next source if a proxy returns 404 or 410. This does not override your private module settings.</p></section><section><h2>Restore your previous settings</h2><pre>go env -u GOPROXY</pre><p>If you previously used a custom proxy, restore the value you recorded instead.</p></section><a class="btn primary" href="/browse">Browse modules</a></div>','setup')
}
export function browseRepository(modules,url) {
 const list=modules.filter(m=>typeof m.path==='string'&&modulePath.test(m.path))
 if(url.pathname==='/setup')return setup(list)
 if(url.pathname.startsWith('/module/')){
  const path=url.pathname.slice('/module/'.length)
  const m=modulePath.test(path)?list.find(m=>m.path===path):null
  return m?detail(m,url):shell('Module not found','<h1>Module not found</h1><p>This path is not in the published GoPorted module index.</p><a class="btn primary" href="/browse">Browse modules</a>','modules',404)
 }
 return landing(list,url)
}

