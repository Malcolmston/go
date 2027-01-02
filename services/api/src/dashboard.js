import { portalServiceCss, portalHeader, portalCrumb } from '../../shared/portal-theme.mjs';
import names from './hosted-repos.json' with {type:'json'};
const HOST='https://api.goported.com', SESSION='__Host-goported-dashboard', MAX=96*1024;
const repos=new Set(names), uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/, sha=/^[a-f0-9]{40}$/;
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const css=`
*{box-sizing:border-box}body{margin:0;font:14px/1.6 system-ui,sans-serif;color:var(--ink);background:var(--bg)}header{background:var(--card);border-bottom:1px solid var(--edge)}nav{max-width:1120px;margin:auto;display:flex;align-items:center;gap:20px;padding:15px 22px;flex-wrap:wrap}nav .brand{font-size:20px;font-weight:760;color:var(--ink);margin-right:auto}a{color:var(--green);text-decoration:none}a:hover{text-decoration:underline}main{max-width:1120px;margin:auto;padding:30px 22px 60px}h1{font-size:30px;letter-spacing:-1px;line-height:1.2;margin:0 0 8px}h2{font-size:18px;margin:0 0 12px}p{color:var(--muted);margin:0 0 14px}.panel{border:1px solid var(--edge);border-radius:12px;background:var(--card);padding:20px;margin:16px 0}.narrow{max-width:580px;margin:30px auto}.grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:18px}.panel .grid{grid-template-columns:1fr 1fr}label{display:block;font-weight:600;margin:12px 0 5px}input,textarea,select,button,.button{font:inherit;border:1px solid var(--edge);border-radius:7px;padding:10px 12px;color:var(--ink);background:var(--card)}input,textarea,select{width:100%;min-width:0}textarea{resize:vertical;min-height:100px}textarea.code{font:12px/1.6 ui-monospace,monospace;min-height:260px}button,.button{display:inline-block;cursor:pointer;font-weight:650}button.primary,.primary{color:white;background:var(--accent);border-color:var(--accent)}input:focus,textarea:focus,select:focus,a:focus-visible,button:focus{outline:2px solid var(--green);outline-offset:2px}.inline{display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap}.list{list-style:none;padding:0;margin:0}.item{display:flex;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid var(--edge);padding:12px 0;overflow-wrap:anywhere}.item a{font-weight:650}.badge{background:var(--tint);color:var(--green);font-size:12px;font-weight:650;padding:3px 9px;border-radius:5px;white-space:nowrap}.muted{color:var(--muted);font-size:12px}.mono,code{font-family:ui-monospace,monospace;overflow-wrap:anywhere}.notice{background:var(--tint);border-radius:8px;padding:12px;color:var(--ink);margin:12px 0}.diff{overflow:auto;border:1px solid var(--edge);border-radius:8px;max-height:65vh;font:12px/1.65 ui-monospace,monospace;white-space:pre}.diff div{min-width:max-content;padding:0 12px}.add{background:var(--portal-positive-bg);color:var(--portal-positive)}.del{background:var(--portal-danger-bg);color:var(--portal-danger)}.same{color:var(--muted)}.headerline{display:flex;align-items:start;justify-content:space-between;gap:16px;flex-wrap:wrap}footer{color:var(--muted);font-size:12px;margin-top:28px}@media(max-width:720px){.grid,.panel .grid{grid-template-columns:1fr}nav{gap:10px}main{padding:22px 15px}.panel{padding:15px}h1{font-size:25px}}
`;
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
function html(title,body,actor=null,status=200,extra={},active="admin"){
 const account=actor?'<span class="muted">'+e(actor.id)+'</span><form method="post" action="/dashboard/logout"><button>Sign out</button></form>':'';
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(title)+' · GoPorted</title><style>'+css+portalServiceCss+'</style></head><body class="portal-service">'+portalHeader(active,account)+'<main class="portal-service-main" id="service-main">'+portalCrumb(active,title)+body+'<footer>GoPorted · Developer platform</footer></main></body></html>',{status,headers:{...headers,...extra}})
}
const redirect=(path,cookie)=>new Response(null,{status:303,headers:{Location:path,'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})}});
const cookie=(value,max=3600)=>SESSION+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+max;
const has=(actor,scope)=>actor.scopes.includes(scope);
const purl=id=>'/dashboard/code/'+encodeURIComponent(id);
const form=(action,body,label)=>'<form method="post" action="'+e(action)+'">'+body+'<p></p><button class="primary">'+e(label)+'</button></form>';
const hidden=(name,value)=>'<input type="hidden" name="'+e(name)+'" value="'+e(value)+'">';
const field=(name,label,value='',opts='')=>'<label for="'+name+'">'+e(label)+'</label><input id="'+name+'" name="'+name+'" value="'+e(value)+'" '+opts+'>';
const text=(name,label,value='',opts='')=>'<label for="'+name+'">'+e(label)+'</label><textarea id="'+name+'" name="'+name+'" '+opts+'>'+e(value)+'</textarea>';
const badge=state=>'<span class="badge">'+e(state)+'</span>';
const now=()=>new Date().toISOString();
function bad(status,message){throw Object.assign(Error(message),{dashboardStatus:status})}
async function boundedForm(req){
 if(!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))bad(415,'Unsupported form encoding');
 const reader=req.body?.getReader();if(!reader)bad(400,'Missing form');
 const chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX){await reader.cancel();bad(413,'Form exceeds 96 KiB')};chunks.push(value)}}finally{reader.releaseLock()}
 const b=new Uint8Array(n);let at=0;for(const c of chunks){b.set(c,at);at+=c.length}
 const params=new URLSearchParams(new TextDecoder().decode(b));
 if([...params.keys()].some(k=>params.getAll(k).length!==1))bad(400,'Duplicate form field');
 return params
}
const get=(f,key,max,required=true)=>{const v=f.get(key);if(v===null||(!v.trim()&&required)||v.length>max)bad(400,'Invalid '+key);return v};
const digest=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const random=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join('');
function principal(row){if(!row||row.revoked_at||!(Date.parse(row.expires_at)>Date.now()))return null;try{const scopes=JSON.parse(row.scopes);if(!Array.isArray(scopes))return null;return {id:row.principal_id,scopes:scopes.filter(s=>['submissions:read','submissions:write','submissions:review','submissions:publish','submissions:run'].includes(s))}}catch{return null}}
async function session(req,db){
 const value=req.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(SESSION+'='))?.slice(SESSION.length+1);
 if(!value||!/^[0-9a-f]{64}$/.test(value))return null;
 const hash=await digest(value);
 const row=await db.prepare('SELECT t.principal_id,t.scopes,t.expires_at,t.revoked_at,s.expires_at AS session_expiry FROM dashboard_sessions s JOIN api_tokens t ON t.token_hash=s.token_hash WHERE s.id_hash=?').bind(hash).first();
 if(!row||!(Date.parse(row.session_expiry)>Date.now()))return null;
 const actor=principal(row);return actor?{...actor,sessionHash:hash}:null
}
function login(message=''){return html('Sign in','<section class="panel narrow"><h1>Sign in</h1><p>Use your maintainer-issued GoPorted contributor credential. Public source browsing does not require an account.</p>'+(message?'<div class="notice">'+e(message)+'</div>':'')+form('/dashboard/login',field('credential','Access credential','','type="password" autocomplete="off" required maxlength="48"'),'Sign in')+'</section>')}
function requireRole(a,s){if(!has(a,s))bad(403,'You do not have permission for this action')}
const safePath=p=>typeof p==='string'&&p.length<=240&&p.split('/').every(s=>/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(s)&&!['vendor','node_modules'].includes(s))&&/\.(go|md|txt)$/.test(p);
async function withRepo(env,name,callback){if(!repos.has(name)||!env.HOSTED_GIT)bad(404,'Repository unavailable');let repo;try{repo=await env.HOSTED_GIT.get(name);return await callback(repo)}finally{try{repo?.[Symbol.dispose]?.()}catch{}}}
async function head(repo){const refs=await repo.listRefs({prefix:'refs/heads/main',limit:1});const h=refs.refs.find(r=>r.name==='refs/heads/main')?.hash;if(!sha.test(h||''))bad(409,'Main branch unavailable');return h}
async function fileAt(repo,base,path){
 const bits=path.split('/'),name=bits.pop(),parent=bits.join('/');
 const tree=await repo.readTree({ref:base,path:parent,limit:1000});
 if(!tree||tree.truncated||tree.incomplete)bad(409,'Parent directory unavailable or too large');
 const entry=tree.entries.find(x=>x.name===name);
 if(!entry)return null;
 if(!['100644','100755'].includes(entry.mode)||!Number.isSafeInteger(entry.size)||entry.size>32768)bad(400,'Only regular UTF-8 text files up to 32 KiB may be proposed');
 const blob=await repo.readFile({ref:base,path});if(!blob||blob.size>32768)bad(409,'Base file unavailable');
 let result;try{result=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await blob.arrayBuffer());if(result.includes('\0'))throw Error()}catch{bad(400,'Binary files are not supported')}
 return result;
}
function diff(oldText,newText){
 const a=(oldText??'').split('\n'),b=newText.split('\n');let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 const lines=[];const push=(arr,cls,prefix)=>{for(const l of arr)lines.push('<div class="'+cls+'">'+prefix+e(l)+'</div>')};
 push(a.slice(Math.max(0,start-3),start),'same','  ');push(a.slice(start,a.length-end),'del','- ');push(b.slice(start,b.length-end),'add','+ ');push(b.slice(b.length-end,b.length-end+3),'same','  ');return '<div class="diff">'+lines.join('')+'</div>'
}
async function load(db,id){if(!uuid.test(id))bad(404,'Proposal not found');const p=await db.prepare('SELECT * FROM code_proposals WHERE id=?').bind(id).first();if(!p)bad(404,'Proposal not found');return p}
function visible(p,a){if(p.owner_id!==a.id&&!has(a,'submissions:review')&&!has(a,'submissions:publish')&&!has(a,'submissions:run'))bad(404,'Proposal not found')}
async function update(db,p,state,actor,extra={}){
 const columns=['state=?','updated_at=?','last_actor=?','revision=revision+1'];const args=[state,now(),actor.id];
 const allowed=['reviewer_id','reviewer_note','publisher_id','validation_note','runner_id','published_sha'];
 for(const [k,v] of Object.entries(extra)){if(!allowed.includes(k))throw Error();columns.push(k+'=?');args.push(v)}
 const row=await db.prepare('UPDATE code_proposals SET '+columns.join(',')+' WHERE id=? AND revision=? AND state=? RETURNING *').bind(...args,p.id,p.revision,p.state).first();if(!row)bad(409,'Proposal changed; reload');return row
}
const queueRow=p=>'<li class="item"><div><a href="'+purl(p.id)+'">'+e(p.title)+'</a><div class="muted">'+e(p.repository)+' / '+e(p.path)+'</div></div>'+badge(p.state)+'</li>';
async function home(db,a,url){
 requireRole(a,'submissions:read');
 const broader=has(a,'submissions:review')||has(a,'submissions:publish')||has(a,'submissions:run');
 const selected=url.searchParams.get('state')||'';const states=['pending','approved','queued','publishing','published','rejected','withdrawn'];if(selected&&!states.includes(selected))bad(400,'Invalid state filter');const where=[],args=[];if(!broader){where.push('owner_id=?');args.push(a.id)}if(selected){where.push('state=?');args.push(selected)}
 const rows=(await db.prepare('SELECT id,title,repository,path,state FROM code_proposals '+(where.length?'WHERE '+where.join(' AND ')+' ':'')+'ORDER BY updated_at DESC LIMIT 100').bind(...args).all()).results;
 const metadata=(await db.prepare('SELECT id,kind,title,package,state FROM submissions '+(has(a,'submissions:review')?'':'WHERE owner_id=? ')+'ORDER BY updated_at DESC LIMIT 100').bind(...(has(a,'submissions:review')?[]:[a.id])).all()).results;
 return html('Dashboard','<div class="headerline"><div><h1>Contributions</h1><p>Review and track changes to GoPorted packages.</p></div>'+(has(a,'submissions:write')?'<a class="button primary" href="/dashboard/new">New code proposal</a>':'')+'</div><div class="grid"><section class="panel"><h2>Code proposals</h2><form method="get" action="/dashboard" class="inline"><label for="filter">Status</label><select id="filter" name="state"><option value="">All states</option>'+states.map(state=>'<option value="'+state+'"'+(selected===state?' selected':'')+'>'+state+'</option>').join('')+'</select><button>Filter</button></form><ul class="list">'+(rows.map(queueRow).join('')||'<li class="muted">No code proposals yet.</li>')+'</ul></section><aside><section class="panel"><h2>Pending package requests</h2><ul class="list">'+(metadata.map(m=>'<li class="item"><div><a href="/dashboard/submission/'+e(m.kind)+'/'+e(m.id)+'">'+e(m.title)+'</a><div class="muted">'+e(m.package)+'</div></div>'+badge(m.state)+'</li>').join('')||'<li class="muted">No package requests.</li>')+'</ul>'+(has(a,'submissions:write')?'<p><a href="/dashboard/request">New package, version, patch or fix request</a></p>':'')+'</section><section class="panel"><h2>Access</h2><p>'+e(a.scopes.join(' · '))+'</p><p>Protected main branches. Code proposals are immutable and require an independent reviewer and a separate publisher.</p></section></aside></div>',a)
}
function newPage(a){requireRole(a,'submissions:write');return html('New code proposal','<h1>New code proposal</h1><p>Select a repository and file. The current main commit and exact original contents will be captured before you edit.</p><section class="panel">'+form('/dashboard/prepare','<label for="repository">Repository</label><select id="repository" name="repository">'+names.map(n=>'<option>'+e(n)+'</option>').join('')+'</select>'+field('path','File path','','required maxlength="240" placeholder="example.go"')+'<label for="operation">Change type</label><select id="operation" name="operation"><option value="edit">Edit existing file</option><option value="add">Add file in existing directory</option></select>','Load base file')+'</section>',a)}
async function prepare(env,a,f){
 requireRole(a,'submissions:write');const name=get(f,'repository',64),path=get(f,'path',240),operation=get(f,'operation',4);if(!safePath(path)||!['edit','add'].includes(operation))bad(400,'Allowed paths: regular .go, .md or .txt files inside existing directories');
 const {base,old}=await withRepo(env,name,async repo=>{const base=await head(repo);return {base,old:await fileAt(repo,base,path)}});
 if((operation==='add')!==(old===null))bad(409,'File existence does not match selected change type');
 return html('Edit proposal','<h1>'+e(path)+'</h1><p class="mono">'+e(name)+' · main @ '+e(base)+'</p><section class="panel">'+form('/dashboard/create',hidden('repository',name)+hidden('path',path)+hidden('operation',operation)+hidden('base',base)+field('title','Proposal title','','required maxlength="160"')+text('content','Proposed complete file contents',old??'','class="code" spellcheck="false" maxlength="32768"')+'<p>Only the exact submitted text can be reviewed and published. No code is executed by the dashboard.</p>','Submit for review')+'</section>',a)
}
async function createCode(env,a,f){
 requireRole(a,'submissions:write');const name=get(f,'repository',64),path=get(f,'path',240),operation=get(f,'operation',4),base=get(f,'base',40),title=get(f,'title',160),content=get(f,'content',32768,false);
 if(!safePath(path)||!sha.test(base)||!['edit','add'].includes(operation)||new TextEncoder().encode(content).length>32768||content.includes('\0'))bad(400,'Invalid proposal');
 const old=await withRepo(env,name,async repo=>{if(await head(repo)!==base)bad(409,'Main moved; reload base file');return fileAt(repo,base,path)});
 if((operation==='add')!==(old===null)||old===content)bad(409,'No valid change to submit');
 const id=crypto.randomUUID(),stamp=now();
 await env.DB.prepare('INSERT INTO code_proposals(id,owner_id,repository,base_sha,path,operation,title,old_text,new_text,created_at,updated_at,last_actor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,a.id,name,base,path,operation,title,old,content,stamp,stamp,a.id).run();
 return redirect(purl(id))
}
async function detail(env,a,p){
 visible(p,a);
 let actions='';
 const rev=hidden('revision',p.revision);
 if(p.state==='pending'&&p.owner_id===a.id&&has(a,'submissions:write'))actions+=form(purl(p.id)+'/withdraw',rev,'Withdraw proposal');
 if(p.state==='pending'&&p.owner_id!==a.id&&has(a,'submissions:review'))actions+=form(purl(p.id)+'/review',rev+'<label for="decision">Decision</label><select id="decision" name="decision"><option value="approved">Approve</option><option value="rejected">Reject</option></select>'+text('note','Review note','','maxlength="1000"'),'Record review');
 if(p.state==='approved'&&has(a,'submissions:publish')&&p.owner_id!==a.id&&p.reviewer_id!==a.id)actions+=form(purl(p.id)+'/queue',rev+text('note','Validation evidence / test run reference','','required maxlength="1000"')+'<p>Queue the exact approved change for a trusted operator. Publication fails if main has moved.</p>','Authorize publication');
 if(p.state==='queued'&&has(a,'submissions:publish'))actions+='<div class="notice">Publication authorized. The trusted operator runs the reviewed publishing script with proposal ID <code>'+e(p.id)+'</code>. See the operator runbook for the private runner credential and Wrangler path.</div>';
 const audit=(await env.DB.prepare('SELECT actor_id,state,revision,occurred_at FROM code_proposal_audit WHERE proposal_id=? ORDER BY id DESC LIMIT 30').bind(p.id).all()).results;
 return html(p.title,'<a href="/dashboard">← Contributions</a><div class="headerline"><div><h1>'+e(p.title)+'</h1><p class="mono">'+e(p.repository)+' / '+e(p.path)+' · main @ '+e(p.base_sha)+'</p></div>'+badge(p.state)+'</div><div class="grid"><section class="panel"><h2>Code changes</h2>'+diff(p.old_text,p.new_text)+'</section><aside><section class="panel"><h2>Review and publish</h2><p>Submitted by '+e(p.owner_id)+'</p>'+(p.reviewer_id?'<p>Reviewer: '+e(p.reviewer_id)+'<br>'+e(p.reviewer_note)+'</p>':'')+(p.publisher_id?'<p>Publisher: '+e(p.publisher_id)+'<br>'+e(p.validation_note)+'</p>':'')+(p.published_sha?'<p><a href="https://git.goported.com/repo/'+e(p.repository)+'?ref='+e(p.published_sha)+'">Published commit '+e(p.published_sha.slice(0,8))+'</a></p>':'')+(actions||'<p>No actions available for your role and this state.</p>')+'</section><section class="panel"><h2>Audit log</h2><ul class="list">'+audit.map(x=>'<li class="item"><div>'+e(x.actor_id)+'<div class="muted">'+e(x.occurred_at)+'</div></div>'+badge(x.state)+'</li>').join('')+'</ul></section></aside></div>',a)
}
async function act(env,a,p,action,f){
 visible(p,a);if(get(f,'revision',10)!==String(p.revision))bad(409,'Proposal changed; reload');
 if(action==='withdraw'){requireRole(a,'submissions:write');if(p.owner_id!==a.id||p.state!=='pending')bad(403,'Only the pending owner may withdraw');await update(env.DB,p,'withdrawn',a)}
 else if(action==='review'){requireRole(a,'submissions:review');if(p.owner_id===a.id||p.state!=='pending')bad(403,'Independent review of a pending proposal required');const decision=get(f,'decision',8),note=get(f,'note',1000,false);if(!['approved','rejected'].includes(decision)||decision==='rejected'&&!note.trim())bad(400,'Review decision or rejection note invalid');await update(env.DB,p,decision,a,{reviewer_id:a.id,reviewer_note:note})}
 else if(action==='queue'){requireRole(a,'submissions:publish');if(p.state!=='approved'||!p.reviewer_id||[p.owner_id,p.reviewer_id].includes(a.id))bad(403,'Independent publisher and approved proposal required');const note=get(f,'note',1000);await withRepo(env,p.repository,async repo=>{if(await head(repo)!==p.base_sha)bad(409,'Main changed; submit a new proposal')});await update(env.DB,p,'queued',a,{publisher_id:a.id,validation_note:note})}
 else bad(404,'Action not found');
 return redirect(purl(p.id))
}
const kinds=['packages','versions','patches','fixes'];
function jsonReq(path,body,revision){return new Request(HOST+path,{method:'POST',headers:{'Content-Type':'application/json',...(revision?{'If-Match':'"'+revision+'"'}:{})},body:JSON.stringify(body)})}
async function metadataDetail(env,a,kind,id){
 if(!kinds.includes(kind)||!uuid.test(id))bad(404,'Submission not found');
 const p=await env.DB.prepare('SELECT * FROM submissions WHERE kind=? AND id=?').bind(kind,id).first();
 if(!p||p.owner_id!==a.id&&!has(a,'submissions:review'))bad(404,'Submission not found');
 const review=p.state==='pending'&&p.owner_id!==a.id&&has(a,'submissions:review')?form('/dashboard/submission/'+kind+'/'+id+'/review',hidden('revision',p.revision)+'<label for="decision">Decision</label><select id="decision" name="decision"><option value="approved">Approve</option><option value="rejected">Reject</option></select>'+text('note','Reviewer note','','maxlength="1000"'),'Record review'):'';
 return html(p.title,'<a href="/dashboard">← Contributions</a><div class="headerline"><h1>'+e(p.title)+'</h1>'+badge(p.state)+'</div><section class="panel"><p class="mono">'+e(p.package)+'</p><p>'+e(p.summary)+'</p><p>Owner: '+e(p.owner_id)+'</p>'+(p.version?'<p>Version: '+e(p.version)+'</p>':'')+(p.patch_url?'<p>Patch reference (not fetched): <code>'+e(p.patch_url)+'</code></p>':'')+(p.reviewer_note?'<p>Reviewer note: '+e(p.reviewer_note)+'</p>':'')+review+'<p>Package requests are metadata only. To publish code, submit an exact code proposal separately.</p></section>',a)
}
export async function dashboard(req,env,helpers){
 const url=new URL(req.url),path=url.pathname;let a=null;
 try{
  if(!['GET','POST'].includes(req.method))bad(405,'Method not allowed');
  if(req.method==='POST'&&req.headers.get('Origin')!==HOST)bad(403,'Invalid form origin');
  if(path==='/dashboard/login'&&req.method==='POST'){
   const f=await boundedForm(req),token=get(f,'credential',48);
   if(!/^gptd_[A-Za-z0-9_-]{43}$/.test(token))return login('Invalid or expired credential.');
   const hash=await digest(token),row=await env.DB.prepare('SELECT principal_id,scopes,expires_at,revoked_at FROM api_tokens WHERE token_hash=?').bind(hash).first(),actor=principal(row);
   if(!actor||!has(actor,'submissions:read'))return login('Invalid or expired credential.');
   const id=random(),expiry=new Date(Math.min(Date.now()+3600000,Date.parse(row.expires_at))).toISOString();
   await env.DB.prepare('DELETE FROM dashboard_sessions WHERE expires_at<=?').bind(now()).run();
   await env.DB.prepare('INSERT INTO dashboard_sessions(id_hash,token_hash,expires_at) VALUES(?,?,?)').bind(await digest(id),hash,expiry).run();
   return redirect('/dashboard',cookie(id))
  }
  a=await session(req,env.DB);
  if(!a){if(req.method==='GET')return login();bad(401,'Sign in first')}
  if(req.method==='POST')await helpers.rate(env.API_MUTATION_LIMIT,a.id);
  if(path==='/dashboard/logout'&&req.method==='POST'){await env.DB.prepare('DELETE FROM dashboard_sessions WHERE id_hash=?').bind(a.sessionHash).run();return redirect('/dashboard',cookie('',0))}
  if(path==='/dashboard'&&req.method==='GET')return await home(env.DB,a,url);
  if(path==='/dashboard/new'&&req.method==='GET')return newPage(a);
  if(path==='/dashboard/prepare'&&req.method==='POST')return await prepare(env,a,await boundedForm(req));
  if(path==='/dashboard/create'&&req.method==='POST')return await createCode(env,a,await boundedForm(req));
  if(path==='/dashboard/request'&&req.method==='GET'){requireRole(a,'submissions:write');return html('New request','<h1>New package request</h1><section class="panel">'+form('/dashboard/request','<label for="kind">Request type</label><select id="kind" name="kind">'+kinds.map(k=>'<option>'+k+'</option>').join('')+'</select>'+field('title','Title','','required maxlength="160"')+field('package','Import path','','required maxlength="240"')+text('summary','Summary','','required maxlength="2000"')+field('version','Version (required for versions)','','maxlength="100"')+field('patchURL','Optional HTTPS patch reference','','type="url" maxlength="2048"'),'Submit request')+'</section>',a)}
  if(path==='/dashboard/request'&&req.method==='POST'){requireRole(a,'submissions:write');const f=await boundedForm(req),kind=get(f,'kind',10);if(!kinds.includes(kind))bad(400,'Invalid request type');const body={title:get(f,'title',160),package:get(f,'package',240),summary:get(f,'summary',2000),version:f.get('version')||null,patchURL:f.get('patchURL')||null};const res=await helpers.create(jsonReq('/v1/'+kind,body),env.DB,kind,a);const item=await res.json();return redirect('/dashboard/submission/'+kind+'/'+item.id)}
  const m=path.match(/^\/dashboard\/submission\/([a-z]+)\/([a-f0-9-]+)(?:\/(review))?$/);
  if(m){const [,kind,id,action]=m;if(!kinds.includes(kind)||!uuid.test(id))bad(404,'Submission not found');if(!action&&req.method==='GET')return await metadataDetail(env,a,kind,id);if(action&&req.method==='POST'){const f=await boundedForm(req);await helpers.review(jsonReq('/v1/'+kind+'/'+id+'/review',{state:get(f,'decision',8),reviewerNote:get(f,'note',1000,false)||null},get(f,'revision',10)),env.DB,kind,id,a);return redirect('/dashboard/submission/'+kind+'/'+id)}}
  const p=path.match(/^\/dashboard\/code\/([a-f0-9-]+)(?:\/(review|queue|withdraw))?$/);
  if(p){const row=await load(env.DB,p[1]);if(!p[2]&&req.method==='GET')return await detail(env,a,row);if(p[2]&&req.method==='POST')return await act(env,a,row,p[2],await boundedForm(req))}
  bad(404,'Page not found')
 }catch(err){const status=err.dashboardStatus||err.status||503;return html('Request unavailable','<section class="panel"><h1>'+e(status===503?'Service temporarily unavailable':err.message)+'</h1><a href="/dashboard">Return to dashboard</a></section>',a,status)}
}
// Verify that only the exact approved path changed, including mode preservation.
// No execution or retrieval of external source URLs happens in this service.
async function verifyCommit(repo,p,commit){
 if(await head(repo)!==commit)bad(409,'Published commit is not main HEAD');
 const c=await repo.readCommit(commit);if(!c||c.parents.length!==1||c.parents[0]!==p.base_sha)bad(409,'Commit parent differs from approved base');
 const bits=p.path.split('/');let parent='';
 for(let i=0;i<bits.length;i++){
  const [before,after]=await Promise.all([repo.readTree({ref:p.base_sha,path:parent,limit:1000}),repo.readTree({ref:commit,path:parent,limit:1000})]);
  if(!before||!after||before.truncated||after.truncated||before.incomplete||after.incomplete)bad(409,'Cannot verify changed tree');
  const n=bits[i],old=before.entries.find(x=>x.name===n),next=after.entries.find(x=>x.name===n);
  const siblings=t=>JSON.stringify(t.entries.filter(x=>x.name!==n).map(x=>[x.name,x.mode,x.hash]).sort((a,b)=>a[0].localeCompare(b[0])));
  if(siblings(before)!==siblings(after)||!next)bad(409,'Commit contains an unapproved change');
  if(i<bits.length-1){if(!old||!['40000','040000'].includes(old.mode)||old.mode!==next.mode)bad(409,'Directory changed');parent+=(parent?'/':'')+n}
  else if(!['100644','100755'].includes(next.mode)||(p.operation==='add'?old!==undefined||next.mode!=='100644':!old||old.mode!==next.mode))bad(409,'File type or mode changed')
 }
 if(await fileAt(repo,commit,p.path)!==p.new_text)bad(409,'Published contents do not match review');
}
export async function runnerRoute(req,env,a,bodyReader){
 const url=new URL(req.url),m=url.pathname.match(/^\/v1\/publication\/([a-f0-9-]+)\/(claim|complete)$/);
 try{
  requireRole(a,'submissions:run');if(!m||req.method!=='POST')bad(404,'Route not found');
  const p=await load(env.DB,m[1]);
  if([p.owner_id,p.reviewer_id,p.publisher_id].includes(a.id))bad(403,'Independent publishing runner required');
  if(m[2]==='claim'){
   if(p.state!=='queued'||!p.publisher_id||!p.reviewer_id)bad(409,'Proposal is not queued');
   await withRepo(env,p.repository,async repo=>{if(await head(repo)!==p.base_sha)bad(409,'Main changed; publication blocked')});
   const row=await update(env.DB,p,'publishing',a,{runner_id:a.id});
   return Response.json({id:row.id,repository:row.repository,branch:'main',base:row.base_sha,path:row.path,operation:row.operation,oldText:row.old_text,newText:row.new_text,title:row.title},{headers:{'Cache-Control':'no-store'}})
  }
  if(p.state!=='publishing'||p.runner_id!==a.id)bad(409,'Not claimed by this runner');
  const body=await bodyReader(req),commit=body.commit;if(Object.keys(body).length!==1||!sha.test(commit||''))bad(400,'Invalid commit ID');
  await withRepo(env,p.repository,repo=>verifyCommit(repo,p,commit));
  await update(env.DB,p,'published',a,{published_sha:commit});
  return Response.json({id:p.id,state:'published',commit},{headers:{'Cache-Control':'no-store'}})
 }catch(err){return Response.json({error:{message:err.dashboardStatus?err.message:'Publication could not be verified'}},{status:err.dashboardStatus||503,headers:{'Cache-Control':'no-store'}})}
}

export function apiLanding(){
 return html('API','<div class="headerline"><div><h1>GoPorted API</h1><p>Access package metadata and submit changes through the versioned developer API.</p></div><a class="button primary" href="/openapi.json">OpenAPI specification</a></div><div class="grid"><section class="panel"><h2>Public catalog</h2><p>Read library, package and documentation metadata without signing in.</p><ul class="list"><li class="item"><a href="/v1/catalog/libraries">Libraries</a><code>GET</code></li><li class="item"><a href="/v1/catalog/packages">Packages</a><code>GET</code></li><li class="item"><a href="/v1/catalog/repositories">Git repositories</a><code>GET</code></li><li class="item"><a href="/v1/catalog/modules">Published modules</a><code>GET</code></li></ul><p><a href="https://goported.com/developers">Developer documentation</a></p></section><section class="panel"><h2>Contributions</h2><p>Authenticated contributors can propose package, version, patch and fix submissions. Review and publication require the appropriate permissions.</p><a class="button" href="/dashboard">Open contribution dashboard</a></section></div><section class="panel"><h2>Service</h2><p>API version: <code>v1</code></p><div class="inline"><a href="/health">Health endpoint</a><a href="/openapi.json">API reference (JSON)</a></div></section>',null,200,{'Vary':'Accept'},'api')
}
