const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const registry='https://repository.goported.com'
const escapedVersion=v=>v.replace(/[A-Z]/g,c=>'!'+c.toLowerCase())
export function releasesPanel(name,modules,offset=0){
 const prefix='goported.com/'+name
 const relevant=modules.filter(m=>m.path===prefix||m.path.startsWith(prefix+'/'))
 const entries=relevant.flatMap(m=>m.versions.map(v=>({...v,module:m.path,latest:v.version===m.latest})))
 const page=entries.slice(offset,offset+30)
 const rows=page.map(v=>{
  const base=registry+'/'+v.module+'/@v/'+escapedVersion(v.version)
  const detail=registry+'/module/'+v.module+'?version='+encodeURIComponent(v.version)
  return '<article class="release-row"><div class="release-info"><div class="release-title"><a href="'+e(detail)+'">'+e(v.version)+'</a>'+(v.latest?'<span class="badge">Latest</span>':'')+'</div><p class="caption mono">'+e(v.module)+'</p><p class="caption">'+(v.source==='published-r2'?'Published GoPorted registry artifact':'Historical public Go proxy version')+'</p><code class="release-install">go get '+e(v.module+'@'+v.version)+'</code></div><details class="release-assets"><summary>Package assets</summary><div><a href="'+e(base+'.zip')+'">Module ZIP</a><a href="'+e(base+'.mod')+'">go.mod</a><a href="'+e(base+'.info')+'">Version metadata</a></div></details></article>'
 }).join('')
 const link=(n,l)=>'<a href="/repo/'+e(name)+'?view=releases&offset='+n+'">'+l+'</a>'
 return '<div class="count"><span>Published releases</span><span>'+entries.length+' versions</span></div><div class="pad release-intro"><p>Install or download published Go modules. Git tags that have not been published to the registry do not appear here.</p><a href="/ci">View PortCI validation and approval runs</a></div>'+(rows||'<div class="pad muted">No published module versions found.</div>')+'<div class="pagination">'+(offset?link(Math.max(0,offset-30),'Previous'):'')+(offset+30<entries.length?link(offset+30,'Next'):'')+'</div>'
}
