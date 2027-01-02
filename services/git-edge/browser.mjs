import gitWorkspaceCss from './browser-style.mjs';
import metadata from './repository-catalog.json' with {type:'json'};
import {renderMarkdown,previewLimit} from './markdown.mjs';
import {sourceLines} from './source-preview.mjs';
import {contributionData,activityPanel} from './activity.mjs';
import {releasesPanel} from './releases.mjs';
import { portalServiceCss, portalHeader, portalCrumb, wantsHTML } from '../shared/portal-theme.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const e = esc
const refOK = s => typeof s === 'string' && s.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._/@+-]*$/.test(s) && !s.includes('..') && !s.includes('//')
const pathOK = s => typeof s === 'string' && s.length <= 500 && (!s || s.split('/').every(v=>v && v!=='.' && v!=='..' && !/[\\\x00-\x1f\x7f]/.test(v)))
const CSS = `
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 system-ui,-apple-system,sans-serif}a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}header{border-bottom:1px solid var(--edge);background:var(--panel)}.top{max-width:1180px;margin:auto;display:flex;align-items:center;gap:24px;padding:15px 24px}.brand{font-size:19px;font-weight:750;letter-spacing:-.6px;color:var(--ink);white-space:nowrap}.brand b{display:inline-grid;place-items:center;background:#08798f;color:white;border-radius:9px;width:34px;height:34px;margin-right:10px;font-family:var(--mono)}nav{display:flex;gap:22px;margin-left:auto;flex-wrap:wrap}nav a{color:var(--muted);font-weight:550}.wrap{max-width:1180px;margin:0 auto;padding:38px 24px 60px}.heading{display:flex;justify-content:space-between;align-items:start;gap:20px;flex-wrap:wrap;margin-bottom:24px}h1{font-size:32px;line-height:1.15;font-weight:700;letter-spacing:-1.25px;margin:0 0 9px}h2{font-size:17px;letter-spacing:-.35px;margin:0 0 13px}p{margin:0 0 13px;color:var(--muted)}.badge{font-size:12px;color:var(--accent);background:var(--tint);border-radius:5px;padding:4px 9px;font-weight:650;white-space:nowrap}.layout{display:grid;grid-template-columns:minmax(0,1fr) 285px;gap:22px}.panel{background:var(--panel);border:1px solid var(--edge);border-radius:12px;overflow:hidden}.pad{padding:20px}.side{align-self:start;display:grid;gap:15px}.search{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}input,select,button,.button{font:inherit;font-weight:550;border:1px solid var(--edge);border-radius:7px;padding:9px 12px;background:var(--panel);color:var(--ink)}input{min-width:0;flex:1;font-weight:400}input:focus,select:focus,button:focus,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.button,button{cursor:pointer;white-space:nowrap}.primary{background:var(--accent);color:white;border-color:var(--accent)}.list{margin:0;padding:0;list-style:none}.row{display:flex;align-items:center;gap:12px;padding:13px 18px;border-bottom:1px solid var(--edge);min-width:0}.row:last-child{border-bottom:0}.row:hover{background:var(--glass-hi)}.row a{font-weight:600;overflow-wrap:anywhere}.row .meta{margin-left:auto;color:var(--muted);font-size:12px;text-align:right}.symbol{width:27px;height:27px;flex:none;display:grid;place-items:center;background:var(--tint);color:var(--accent);border-radius:6px;font:600 12px var(--mono)}.caption{color:var(--muted);font-size:12px}.muted{color:var(--muted)}.mono,code{font-family:var(--mono);font-size:12px;overflow-wrap:anywhere}.count{font-size:12px;color:var(--muted);padding:11px 18px;border-bottom:1px solid var(--edge);background:var(--glass-2);font-weight:600}.crumb{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:16px;color:var(--muted)}.crumb a{overflow-wrap:anywhere}.toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:13px 16px;border-bottom:1px solid var(--edge)}.toolbar form{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.tabs{display:flex;flex-wrap:wrap;gap:4px;margin-left:auto}.tabs a{padding:7px 10px;border-radius:6px;color:var(--muted);font-weight:600}.tabs a.active{color:var(--accent);background:var(--tint)}.clone{display:block;width:100%;font-family:var(--mono);font-size:11px;margin:9px 0 12px}.source{overflow:auto;max-height:72vh;margin:0;font:12px/1.65 var(--mono);tab-size:4;background:var(--code-bg);white-space:pre}.line{display:block;padding-right:16px;min-height:20px}.num{display:inline-block;width:54px;padding-right:14px;text-align:right;color:var(--fg-dim);user-select:none;border-right:1px solid var(--edge);margin-right:13px}.line:nth-child(even){background:var(--glass-2)}.commit{display:block;min-width:0}.commit strong{display:block;overflow-wrap:anywhere}.commit .caption{margin-top:3px}.pagination{padding:12px 18px;display:flex;justify-content:flex-end;gap:12px}.steps{padding-left:20px;margin:0;color:var(--muted)}.steps li{margin:9px 0}.note{background:var(--tint);color:var(--link);border-radius:8px;padding:12px;margin:12px 0}.error{padding:26px}.refgroup{font-weight:600}.visually-hidden{position:absolute;clip:rect(0,0,0,0)}footer{color:var(--muted);border-top:1px solid var(--edge);margin-top:36px;padding-top:14px;font-size:12px}@media(max-width:760px){.top{padding:12px 16px;gap:12px}.brand{font-size:16px}.brand b{width:28px;height:28px;margin-right:6px}nav{gap:10px;font-size:12px}.wrap{padding:25px 15px 40px}.layout{grid-template-columns:minmax(0,1fr)}h1{font-size:27px}.side{grid-template-columns:1fr}.tabs{margin-left:0}.row{padding:12px}.row .meta{font-size:11px}.toolbar{padding:10px}.toolbar select{max-width:190px}}
`
function html(title,body,status=200,active="git") {
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(title)+' · GoPorted</title><style>'+(active==='git'?gitWorkspaceCss:CSS)+portalServiceCss+'</style></head><body class="portal-service">'+portalHeader(active,active==='git'?'<a href="/contribute">Contribution policy</a>':'<a href="/v1/modules">Module index (JSON)</a>')+'<main class="wrap portal-service-main" id="service-main">'+portalCrumb(active,title)+body+'<footer>GoPorted · Open source libraries</footer></main></body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','vary':'Accept','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}})
}
const error=(message,status=404)=>html('Repository browser','<div class="panel error"><h1>'+e(message)+'</h1><a href="/">Back to repositories</a></div>',status)
const urlFor=(name,params={})=>'/repo/'+encodeURIComponent(name)+(Object.keys(params).length?'?'+new URLSearchParams(params).toString():'')
const link=(name,params,label,cls='')=>'<a '+(cls?'class="'+e(cls)+'" ':'')+'href="'+e(urlFor(name,params))+'">'+e(label)+'</a>'
const publicBadge = '<span class="badge"><span class="public-dot" aria-hidden="true"></span>Public</span>'
const reviewPath = (name,section,query='') => '/review/'+encodeURIComponent(name)+'/'+section+query
const reviewNav = (name,section,label,query='') => '<a href="'+e(reviewPath(name,section,query))+'">'+e(label)+'</a>'
function indexPage(names,q) {
 const filter=q.trim().toLowerCase().replace(/^goported\.com\//,'')
 const byName=names.filter(n=>n.includes(filter))
 const visible=byName.length||!filter?byName:names.filter(n=>[metadata[n]?.summary,metadata[n]?.ecosystem,...(metadata[n]?.keywords||[])].join(' ').toLowerCase().includes(filter))
 const rows=visible.map(n=>'<li class="row repo-row"><span class="symbol" aria-hidden="true">'+e(n.slice(0,2).toUpperCase())+'</span><div class="repo-name">'+link(n,{},n)+'<div class="caption mono">goported.com/'+e(n)+'</div>'+(metadata[n]?.summary?'<p class="repo-description">'+e(metadata[n].summary)+'</p>':'')+'</div><span class="language"><span class="language-dot"></span>Go</span>'+publicBadge+'<div class="repo-links" aria-label="'+e(n)+' review links">'+reviewNav(n,'issues','Issues')+reviewNav(n,'pulls','Pull requests')+reviewNav(n,'stacks','Stacks')+'</div></li>').join('')
 return html('Repositories','<section class="dashboard-body" aria-labelledby="repositories-title"><div class="heading"><div><h1 id="repositories-title">Repositories</h1><p>Explore and contribute to GoPorted’s Go libraries.</p></div><a class="button" href="https://goported.com/git">Open in GoPorted ↗</a></div><form class="search" action="/browse" method="get"><label class="visually-hidden" for="q">Find repositories</label><input id="q" type="search" name="q" value="'+e(q)+'" placeholder="Find a repository…" maxlength="80"><button class="primary">Search</button>'+(q?'<a class="button" href="/browse">Clear</a>':'')+'</form><div class="panel"><div class="count"><span>'+visible.length+' of '+names.length+' repositories</span><span aria-label="Sorted alphabetically">Name · A–Z</span></div><ul class="list">'+(rows||'<li class="row muted">No matching repositories.</li>')+'</ul></div></section>')
}
function policyPage() {
 return html('Contribute','<div class="heading"><div><h1>Contribute to GoPorted</h1><p>Public repositories are protected against direct changes.</p></div><span class="badge">Review required</span></div><div class="layout"><section class="panel pad"><h2>How changes are accepted</h2><ol class="steps"><li>Clone the repository and make changes in your own local or separately hosted copy.</li><li>Request a contributor credential from a GoPorted maintainer. Submit a package, version, patch or fix using the authenticated contribution API.</li><li>An independent reviewer approves or rejects the pending submission. Review does not publish code.</li><li>A maintainer validates the changes, tests and publishes them through the private operator workflow.</li></ol><div class="note">Security fixes and other submissions are private to their owner and authorized reviewers.</div><a class="button primary" href="https://api.goported.com/dashboard">Sign in to contributions ↗</a><p><a href="https://api.goported.com/openapi.json">Contribution API specification ↗</a></p></section><aside class="side"><section class="panel pad"><h2>Public access</h2><ul class="steps"><li>Read files, branches and tags</li><li>Clone and fetch code</li><li>No repository creation, direct pushes, edits, deletes or force pushes</li></ul></section><section class="panel pad"><h2>Contributor access</h2><p>Only scoped, authenticated accounts may create or update their own pending submissions. Maintainers control publishing.</p></section></aside></div>')
}
function refOptions(refs,ref){
 const selected=refs.some(x=>x.name===ref)
 let result=selected?'':'<option value="'+e(ref)+'" selected>'+e(ref)+'</option>'
 for(const [kind,label] of [['branch','Branches'],['tag','Tags']]){
  const entries=refs.filter(x=>x.kind===kind)
  if(entries.length)result+='<optgroup label="'+label+'">'+entries.map(x=>'<option value="'+e(x.name)+'"'+(x.name===ref?' selected':'')+'>'+e(x.shortName)+'</option>').join('')+'</optgroup>'
 }
 return result
}
function date(ts){const d=new Date(Number(ts)*1000);return Number.isFinite(d.valueOf())?d.toISOString().slice(0,10):''}
function crumb(name,ref,path){let current='';return '<div class="crumb">'+link(name,{ref},name)+path.split('/').filter(Boolean).map(v=>{current+=(current?'/':'')+v;return '<span>/</span>'+link(name,{ref,path:current},v)}).join('')+'</div>'}
const isRegular = entry=>entry?.mode==='100644'||entry?.mode==='100755'
const isDirectory = entry=>entry?.type==='tree'||entry?.mode==='40000'
const isMarkdown = path=>/\.(?:md|markdown)$/i.test(path)
async function readText(repo,ref,path,entry,limit){
 if(!isRegular(entry)||!Number.isSafeInteger(entry.size)||entry.size<0||entry.size>limit)return null
 const blob=await repo.readFile({ref,path})
 if(!blob||!Number.isSafeInteger(blob.size)||blob.size>limit)return null
 const bytes=await blob.arrayBuffer()
 if(bytes.byteLength>limit)return null
 try{
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  return text.includes('\0')?null:text
 }catch{return null}
}
function cloneMenu(name){
 const clone='https://git.goported.com/'+name+'.git'
 return '<details class="code-menu" id="clone-panel"><summary class="button primary code-summary">Code <span aria-hidden="true">⌄</span></summary><div class="clone-popover"><h2>Clone repository</h2><label class="caption" for="clone">HTTPS</label><input id="clone" class="clone" readonly value="'+e(clone)+'"><code class="clone-command">git clone '+e(clone)+'</code></div></details>'
}
function fileIcon(kind){
 return '<span class="file-icon '+kind+'" aria-hidden="true"></span>'
}
async function repoPage(name,url,env,loadReleases) {
 const requested=url.searchParams.get('ref')||'HEAD', path=url.searchParams.get('path')||'', view=url.searchParams.get('view')||'tree', cursor=url.searchParams.get('cursor')||'', rawOffset=url.searchParams.get('offset')||'0', format=url.searchParams.get('format')||'preview'
 if(!refOK(requested)||!pathOK(path)||!['tree','file','commits','refs','insights','releases'].includes(view)||!['preview','source'].includes(format)||cursor.length>2048||!/^\d{1,4}$/.test(rawOffset))return error('Invalid repository location',400)
 let repo
 try {
  repo=await env.HOSTED_GIT.get(name)
  const refPage=await repo.listRefs({limit:100})
  const ref=requested==='HEAD'?(refPage.head?.target||'HEAD'):requested
  if(!refOK(ref))return error('Invalid reference',400)
  // The binding accepts short ref names or commit IDs, not full refs/heads names.
  // Resolve full refs to an exact commit to avoid ambiguous branch/tag names.
  let resolved=ref
  if(ref===refPage.head?.target&&refPage.head.hash)resolved=refPage.head.hash
  else if(ref.startsWith('refs/')){
   let entry=refPage.refs.find(x=>x.name===ref)
   if(!entry){const lookup=await repo.listRefs({prefix:ref,limit:10});entry=lookup.refs.find(x=>x.name===ref)}
   if(!entry)return error('Reference not found')
   resolved=entry.peeledHash||entry.hash
  }
  const branch=ref.replace(/^refs\/(heads|tags)\//,'')
  const reviewRef=ref.startsWith('refs/heads/')?'?ref='+encodeURIComponent(ref.slice(11)):''
  const reviewTabs=[['issues','Issues'],['pulls','Pull requests'],['stacks','Stacked merges']]
    .map(([section,label])=>reviewNav(name,section,label,reviewRef)).join('')
  const tab=(v,label)=>{const active=view===v||(v==='tree'&&view==='file');return '<a href="'+e(urlFor(name,{ref,view:v}))+'"'+(active?' class="active" aria-current="page"':'')+'>'+e(label)+'</a>'}
  const tabs='<nav class="tabs" aria-label="Repository views">'+tab('tree','Code')+reviewTabs+'<a href="/ci">CI/CD</a>'+tab('commits','Commits')+tab('refs','Branches & tags')+tab('releases','Releases')+tab('insights','Insights')+'</nav>'
  const branches=refPage.refs.filter(x=>x.kind==='branch').length,tags=refPage.refs.filter(x=>x.kind==='tag').length
  const suffix=refPage.cursor?'+':''
  const context={name,ref,path}
  const hidden=(['commits','refs','insights','releases'].includes(view))?'<input type="hidden" name="view" value="'+e(view)+'">':''
  const toolbar='<div class="toolbar code-toolbar"><form method="get" action="'+e(urlFor(name))+'">'+hidden+'<label for="ref" class="visually-hidden">Reference</label><select id="ref" name="ref" aria-label="Reference">'+refOptions(refPage.refs,ref)+'</select><button>View</button></form><div class="ref-links">'+link(name,{ref,view:'refs'},branches+suffix+' '+(branches===1&&!suffix?'branch':'branches'))+link(name,{ref,view:'refs'},tags+suffix+' '+(tags===1&&!suffix?'tag':'tags'))+'</div>'+cloneMenu(name)+'</div>'

  let content='', readme='', license=''
  if(view==='insights'){
   content=activityPanel(contributionData(await repo.log({ref:resolved,limit:1000,offset:0})),branch)
  } else if(view==='releases'){
   content=releasesPanel(name,await loadReleases(),Number(rawOffset))
  } else if(view==='commits'){
   const offset=Number(rawOffset); const commits=await repo.log({ref:resolved,limit:25,offset})
   content='<div class="count">Commit history · '+e(branch)+'</div><ul class="list">'+commits.map(c=>'<li class="row"><span class="symbol">↳</span><div class="commit"><strong>'+e(String(c.message).split('\n')[0])+'</strong><div class="caption">'+e(c.author?.name)+' · '+e(date(c.authoredAt))+'</div></div><span class="meta mono">'+link(name,{ref:c.hash},String(c.hash).slice(0,8))+'</span></li>').join('')+'</ul><div class="pagination">'+(offset?link(name,{ref,view,offset:Math.max(0,offset-25)},'Previous'):'')+(commits.length===25&&offset<9975?link(name,{ref,view,offset:offset+25},'Next'):'')+'</div>'
  } else if(view==='refs'){
   const page=cursor?await repo.listRefs({limit:100,cursor}):refPage
   content='<div class="count">Branches and tags</div><ul class="list">'+page.refs.map(x=>'<li class="row"><span class="symbol">'+(x.kind==='tag'?'tag':'br')+'</span>'+link(name,{ref:x.name},x.shortName)+'<span class="meta mono">'+e(String(x.peeledHash||x.hash).slice(0,8))+'</span></li>').join('')+'</ul><div class="pagination">'+(page.cursor?link(name,{ref,view,cursor:page.cursor},'Next page'):'')+'</div>'
  } else if(view==='file'){
   if(!path)return error('File not found')
   const bits=path.split('/'), file=bits.pop(), parent=bits.join('/')
   // Use metadata to avoid buffering oversized or unknown-size blobs.
   const tree=await repo.readTree({ref:resolved,path:parent,limit:1000})
   const entry=tree?.entries.find(x=>x.name===file)
   if(!isRegular(entry))return error('File not found')
   let preview='<div class="error"><p>This file is not available for text preview. Clone the repository to inspect it.</p></div>'
   const markdown=isMarkdown(path)
   const markdownPreview=markdown&&format==='preview'
   if(markdownPreview&&entry.size>previewLimit)preview='<div class="error"><p>Markdown preview is limited to 64 KiB. Select Source to inspect the file or clone the repository.</p></div>'
   const text=await readText(repo,resolved,path,entry,markdownPreview?previewLimit:262144)
   if(text!==null){
    if(markdownPreview){
     const directories=new Set(tree.entries.filter(isDirectory).map(x=>parent?parent+'/'+x.name:x.name))
     preview='<article class="readme-body">'+renderMarkdown(text,{...context,directories})+'</article>'
    }else preview=sourceLines(text,path)
   }
   const formats=markdown?'<div class="file-formats">'+['preview','source'].map(f=>'<a href="'+e(urlFor(name,{ref,path,view:'file',format:f}))+'"'+(format===f?' aria-current="page"':'')+'>'+ (f==='preview'?'Preview':'Source')+'</a>').join('')+'</div>':''
   content='<div class="count file-heading"><span>'+e(path)+' · '+(Number.isSafeInteger(entry.size)?e(entry.size)+' bytes':'file')+'</span>'+formats+'</div>'+preview
  } else {
   const tree=await repo.readTree({ref:resolved,path,limit:200,...(cursor?{cursor}:{})})
   if(!tree)return error('Directory not found')
   const entries=[...tree.entries].sort((a,b)=>Number(b.type==='tree')-Number(a.type==='tree')||a.name.localeCompare(b.name))
   let latest=''
   if(!path&&!cursor){
    try{
     const [commit]=await repo.log({ref:resolved,limit:1,offset:0})
     if(commit&&/^[a-f0-9]{40}$/.test(commit.hash))latest='<div class="commit-strip"><span class="symbol" aria-hidden="true">↳</span><div class="repo-name"><strong>'+e(String(commit.message||'').split('\n')[0])+'</strong><div class="caption">'+e(commit.author?.name)+' · '+e(date(commit.authoredAt))+'</div></div>'+'<div class="commit-controls">'+link(name,{ref:commit.hash},commit.hash.slice(0,8),'mono')+link(name,{ref,view:'commits'},'History')+'</div></div>'
    }catch{/* Show the file list even when commit metadata is unavailable. */}
   }
   if(!path&&!cursor){
    const entry=entries.find(x=>isRegular(x)&&/^readme\.(?:md|markdown)$/i.test(x.name))
    const licenseEntry=entries.find(x=>isRegular(x)&&/^licen[cs]e(?:\.[a-z0-9]+)?$/i.test(x.name))
    if(licenseEntry)license=link(name,{ref,path:licenseEntry.name,view:'file'},'License')
    if(entry){
     try{
      const text=await readText(repo,resolved,entry.name,entry,previewLimit)
      if(text!==null){
       const directories=new Set(entries.filter(isDirectory).map(x=>x.name))
       readme='<section class="panel readme-panel" id="readme"><div class="count readme-heading"><h2>'+e(entry.name)+'</h2><div>'+link(name,{ref,path:entry.name,view:'file'},'View file')+link(name,{ref,path:entry.name,view:'file',format:'source'},'Source')+'</div></div><article class="readme-body">'+renderMarkdown(text,{name,ref,path:entry.name,directories})+'</article></section>'
      }
     }catch{/* The source tree stays available if documentation cannot be loaded. */}
    }
   }
   content=latest+'<div class="count tree-heading"><span>'+e(path||'Root directory')+' · '+entries.length+' entries</span>'+(readme?'<a href="#readme">README</a>':'')+'</div><ul class="list">'+(path?'<li class="row"><span class="symbol">↑</span>'+link(name,{ref,path:path.split('/').slice(0,-1).join('/')},'Parent directory')+'</li>':'')+entries.map(x=>{
    const sub=path?path+'/'+x.name:x.name
    const directory=isDirectory(x), gitlink=x.mode==='160000'
    const regular=isRegular(x)
    return '<li class="row file-row">'+fileIcon(directory?'folder':gitlink?'submodule':'document')+(directory?link(name,{ref,path:sub},x.name):regular?link(name,{ref,path:sub,view:'file'},x.name):'<span>'+e(x.name)+'</span>')+'<span class="meta">'+(gitlink?'submodule · '+e(String(x.hash).slice(0,8)):directory?'directory':Number.isSafeInteger(x.size)?e(x.size)+' B':'file')+'</span></li>'
   }).join('')+'</ul><div class="pagination">'+(tree.cursor?link(name,{ref:resolved,path,cursor:tree.cursor},'Next page'):'')+'</div>'
  }
  const portal='https://goported.com/git#repo-'+encodeURIComponent(name)
  const pkg='https://repository.goported.com/module/goported.com/'+encodeURIComponent(name)
  const info=metadata[name]||{}
  const actions='<div class="social-actions" data-repo-social="'+e(name)+'"><button type="button" data-star aria-pressed="false">☆ Star</button><button type="button" data-fork>Fork</button><span role="status" data-social-status></span><dialog class="social-dialog" aria-label="Repository actions"><button class="dialog-close" type="button" data-close-social aria-label="Close">×</button><div data-social-body></div></dialog></div><script src="/review/social.js" defer></script>'
  const project='<div class="heading project-heading"><div><div class="project-title"><span class="symbol" aria-hidden="true">'+e(name.slice(0,2).toUpperCase())+'</span><h1><a class="project-owner" href="/browse">GoPorted</a><span class="project-slash" aria-hidden="true"> / </span>'+e(name)+'</h1>'+publicBadge+'</div><span class="project-path mono">goported.com/'+e(name)+'</span></div><div class="project-links">'+actions+'<a class="button" href="'+e(portal)+'">Open in GoPorted ↗</a></div></div>'
  const topics=Array.isArray(info.keywords)?info.keywords.slice(0,8).map(k=>'<span class="topic">'+e(k)+'</span>').join(''):''
  const about='<aside class="side repo-sidebar"><section class="about-section"><h2>About</h2>'+(info.summary?'<p class="about-summary">'+e(info.summary)+'</p>':'')+'<div class="about-module mono">goported.com/'+e(name)+'</div>'+(info.ecosystem?'<p class="caption">Original ecosystem · '+e(info.ecosystem)+'</p>':'')+(topics?'<div class="topics" aria-label="Topics">'+topics+'</div>':'')+'<ul class="about-links"><li>'+link(name,{view:'releases'},'Releases')+'</li><li>'+link(name,{ref,view:'insights'},'Contribution activity')+'</li><li><a href="'+e(pkg)+'">Package versions</a></li><li><a href="https://goported.com/lib/'+e(name)+'">Documentation</a></li>'+(readme?'<li><a href="#readme">README</a></li>':'')+(license?'<li>'+license+'</li>':'')+'<li><a href="/contribute">Contribution policy</a></li></ul></section><section class="about-section"><h2>Repository information</h2><div class="about-facts"><span class="language"><span class="language-dot"></span>Go</span><span class="caption">Public source</span></div><p class="caption">Default branch changes require review.</p><p class="caption">Current reference <span class="mono">'+e(branch)+'</span></p></section><section class="about-section"><h2>Review changes</h2><ul class="about-links"><li>'+reviewNav(name,'issues','Issues',reviewRef)+'</li><li>'+reviewNav(name,'pulls','Pull requests',reviewRef)+'</li><li>'+reviewNav(name,'stacks','Stacked merges',reviewRef)+'</li><li><a href="/ci">PortCI runs</a></li></ul></section></aside>'
  return html(name,project+tabs+'<div class="layout"><section class="repository-content" aria-label="Repository content">'+toolbar+crumb(name,ref,path)+'<div class="panel">'+content+'</div>'+readme+'</section>'+about+'</div>')

 } catch(err){return error(err?.code==='NOT_FOUND'?'Repository not found':'Repository temporarily unavailable',err?.code==='NOT_FOUND'?404:503)}
 finally {try{repo?.[Symbol.dispose]?.()}catch{}}
}
export async function browseGit(request,url,env,names,loadReleases){
 if(url.hostname!=='git.goported.com'||!['GET','HEAD'].includes(request.method))return null
 if(url.pathname==='/contribute')return policyPage()
 if((url.pathname==='/browse'||(url.pathname==='/'&&(wantsHTML(request)||url.searchParams.has('q'))))){
  return indexPage(env.HOSTED_GIT?[...names].sort():[],(url.searchParams.get('q')||'').slice(0,80))
 }
 const m=url.pathname.match(/^\/repo\/([a-z0-9][a-z0-9_-]{0,62})\/?$/)
 if(!m)return null
 if(!env.HOSTED_GIT||!names.has(m[1]))return error('Repository not found')
 return repoPage(m[1],url,env,loadReleases)
}
