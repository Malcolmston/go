// Dependency-free, bounded Markdown previews for the public Git browser.
// Repository-controlled HTML is always escaped. No remote images, scripts,
// styles, or arbitrary HTML are loaded by the preview.
const escape = v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const previewLimit = 64 * 1024
const slug = value=>String(value).toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]+/gu,'').replace(/\s+/gu,'-')||'section'
const headingSlug = value=>slug(value.replace(/!?(?:\[([^\]]*)\])\([^)]*\)/g,'$1').replace(/[`*_~]/g,''))

function safeLink(destination,context) {
 const value=String(destination).trim()
 if(!value||value.length>1024||/[\x00-\x20\x7f\\]/.test(value)||value.startsWith('//'))return ''
 if(value.startsWith('#')){
  try{return '#readme-'+headingSlug(decodeURIComponent(value.slice(1)))}catch{return ''}
 }
 try{
  if(/^[a-z][a-z0-9+.-]*:/i.test(value)){
   const external=new URL(value)
   return ['https:','http:'].includes(external.protocol)&&!external.username&&!external.password?external.href:''
  }
  const base=new URL('https://repository.invalid/')
  const dir=(context.path||'').split('/').slice(0,-1).map(encodeURIComponent).join('/')
  if(dir)base.pathname='/'+dir+'/'
  const relative=new URL(value,base)
  if(relative.origin!==base.origin)return ''
  const path=decodeURIComponent(relative.pathname).replace(/^\/+|\/+$/g,'')
  if(path.length>500||/[\x00-\x1f\x7f\\]/.test(path)||path.split('/').some(x=>x==='.'||x==='..'||(!x&&path)))return ''
  const tree=!path||relative.pathname.endsWith('/')||context.directories?.has(path)
  const params=new URLSearchParams({ref:context.ref||'HEAD',path,...(!tree?{view:'file'}:{})})
  const anchor=relative.hash&&/\.md$/i.test(path)?'#readme-'+headingSlug(decodeURIComponent(relative.hash.slice(1))):''
  return '/repo/'+encodeURIComponent(context.name)+'?'+params+anchor
 }catch{return ''}
}

const makeLink=(label,destination,context,cls='')=>{
 const href=safeLink(destination,context)
 return href?'<a'+(cls?' class="'+cls+'"':'')+' href="'+escape(href)+'" rel="noreferrer">'+label+'</a>':label
}

// Limited inline syntax is deliberate. All unmatched syntax and HTML are text.
function inline(value,context,depth=0){
 if(depth>2)return escape(value)
 const tokens=/\[!\[(?<badge>[^\]\n]{0,200})\]\((?<badgeImg>[^()\s]{1,1024})\)\]\((?<badgeLink>[^()\s]{1,1024})\)|!\[(?<alt>[^\]\n]{0,300})\]\((?<image>[^()\s]{1,1024})\)|\[(?<label>[^\]\n]{1,500})\]\((?<link>[^()\s]{1,1024})\)|`(?<code>[^`\n]{1,2000})`|\*\*(?<strong>[^*\n]{1,2000})\*\*|__(?<bold>[^_\n]{1,2000})__|~~(?<strike>[^~\n]{1,2000})~~|\*(?<em>[^*\n]{1,500})\*/g
 let out='',pos=0
 for(const match of value.matchAll(tokens)){
  out+=escape(value.slice(pos,match.index))
  const g=match.groups
  if(g.badge!==undefined){
   if(g.badge.trim())out+=makeLink(escape(g.badge),g.badgeLink,context,'readme-badge')
  }else if(g.alt!==undefined){
   if(g.alt.trim())out+='<span class="readme-image-alt">'+makeLink('Image: '+escape(g.alt),g.image,context)+'</span>'
  }else if(g.label!==undefined)out+=makeLink(escape(g.label),g.link,context)
  else if(g.code!==undefined)out+='<code>'+escape(g.code)+'</code>'
  else{
   const [tag,body]=g.strong!==undefined?['strong',g.strong]:g.bold!==undefined?['strong',g.bold]:g.strike!==undefined?['del',g.strike]:['em',g.em]
   out+='<'+tag+'>'+inline(body,context,depth+1)+'</'+tag+'>'
  }
  pos=match.index+match[0].length
 }
 return out+escape(value.slice(pos))
}

const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim())
const tableDelimiter=line=>line&&line.includes('|')&&cells(line).length>0&&cells(line).every(x=>/^:?-{3,}:?$/.test(x))
const heading=line=>line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/)
const fence=line=>line.match(/^ {0,3}(`{3,}|~{3,})[^\n]*$/)
const listItem=line=>line.match(/^ {0,3}([-+*]|\d{1,9}\.)\s+(.+)$/)
const horizontal=line=>/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)
const isBlock=(line,next)=>!line.trim()||heading(line)||fence(line)||listItem(line)||/^\s*>/.test(line)||horizontal(line)||(line.includes('|')&&tableDelimiter(next))

export function renderMarkdown(markdown,context){
 const text=String(markdown).slice(0,previewLimit)
 const lines=text.replace(/\r\n?/g,'\n').split('\n')
 const used=new Map(), out=[]
 for(let i=0;i<lines.length;){
  const line=lines[i]
  if(!line.trim()){i++;continue}
  const open=fence(line)
  if(open){
   const marker=open[1], code=[];i++
   while(i<lines.length){
    const trimmed=lines[i].trim()
    if(trimmed.length>=marker.length&&trimmed.split('').every(c=>c===marker[0])){i++;break}
    code.push(lines[i++])
   }
   out.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');continue
  }
  const h=heading(line)
  if(h){
   const base=headingSlug(h[2]), occurrence=used.get(base)||0;used.set(base,occurrence+1)
   const id='readme-'+base+(occurrence?'-'+occurrence:'')
   const level=Math.min(6,h[1].length+1)
   out.push('<h'+level+' id="'+escape(id)+'">'+inline(h[2],context)+'</h'+level+'>');i++;continue
  }
  if(horizontal(line)){out.push('<hr>');i++;continue}
  if(line.includes('|')&&tableDelimiter(lines[i+1])){
   const heads=cells(line), delimiters=cells(lines[i+1]);i+=2
   if(heads.length!==delimiters.length||heads.length>30){
    out.push('<p>'+inline(line,context)+'</p>');continue
   }
   const rows=[]
   while(i<lines.length&&lines[i].trim()&&lines[i].includes('|')){
    const values=cells(lines[i++])
    rows.push('<tr>'+heads.map((_,j)=>'<td>'+inline(values[j]||'',context)+'</td>').join('')+'</tr>')
   }
   out.push('<div class="readme-table"><table><thead><tr>'+heads.map(x=>'<th scope="col">'+inline(x,context)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>');continue
  }
  const list=listItem(line)
  if(list){
   const ordered=/\d/.test(list[1]), tag=ordered?'ol':'ul', items=[]
   while(i<lines.length){
    const m=listItem(lines[i])
    if(!m||/\d/.test(m[1])!==ordered)break
    items.push('<li>'+inline(m[2],context)+'</li>');i++
   }
   out.push('<'+tag+'>'+items.join('')+'</'+tag+'>');continue
  }
  if(/^\s*>/.test(line)){
   const quote=[]
   while(i<lines.length&&/^\s*>/.test(lines[i]))quote.push(lines[i++].replace(/^\s*>\s?/,''))
   out.push('<blockquote><p>'+inline(quote.join(' '),context)+'</p></blockquote>');continue
  }
  const p=[line];i++
  while(i<lines.length&&!isBlock(lines[i],lines[i+1]))p.push(lines[i++])
  out.push('<p>'+inline(p.join(' '),context)+'</p>')
 }
 return out.join('\n')
}
