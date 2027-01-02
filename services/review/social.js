(() => {
'use strict'
const root=document.querySelector('[data-repo-social]')
if(!root)return
const repo=root.dataset.repoSocial
if(!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(repo))return
const endpoint='/review/api/'+repo+'/social'
const star=root.querySelector('[data-star]'),fork=root.querySelector('[data-fork]')
const box=root.querySelector('dialog'),body=box.querySelector('[data-social-body]'),status=root.querySelector('[data-social-status]')
let token=null,state=null,busy=false
const el=(tag,text='',attrs={})=>{
 const node=document.createElement(tag)
 node.textContent=text
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
 return node
}
const button=(label,fn,cls='')=>{const b=el('button',label,{type:'button',class:cls});b.addEventListener('click',fn);return b}
function message(text){status.textContent=text}
function fill(data){
 state=data
 star.textContent=(data.starred?'★ Starred':'☆ Star')+' · '+data.stars
 star.setAttribute('aria-pressed',String(!!data.starred))
 fork.textContent=(data.fork?'Your fork':'Fork')+' · '+data.forks
}
async function call(action,key=token){
 const headers={'Accept':'application/json'}
 if(key)headers.Authorization='Bearer '+key
 if(action)headers['Content-Type']='application/json'
 const response=await fetch(endpoint,{method:action?'POST':'GET',headers,body:action?JSON.stringify({action}):undefined,credentials:'omit',cache:'no-store',redirect:'error'})
 const data=await response.json().catch(()=>null)
 if(!response.ok||!data)throw Error(data?.error||'Repository actions unavailable.')
 return data
}
async function perform(task){
 if(busy)return
 busy=true;root.setAttribute('aria-busy','true');message('')
 try{await task()}catch(e){message(e.message||'Request failed.');if(box.open)body.prepend(el('p',e.message||'Request failed.',{class:'social-error',role:'alert'}))}
 finally{busy=false;root.removeAttribute('aria-busy')}
}
function connect(next){
 body.replaceChildren(el('h2','Connect GoPorted account'),el('p','Use a contributor token from your GoPorted account. It is kept in memory only until you leave this page or disconnect.'))
 const form=el('form','',{method:'post',autocomplete:'off'})
 const label=el('label','GoPorted contributor token',{for:'social-token'})
 const input=el('input','',{id:'social-token',type:'password',required:'',maxlength:'504',autocomplete:'off',placeholder:'Token'})
 // Token input deliberately has no name: it cannot fall back to a URL or form body.
 const submit=el('button','Connect',{type:'submit',class:'primary'})
 form.append(label,input,submit)
 form.addEventListener('submit',event=>{
  event.preventDefault()
  const key=input.value.trim();input.value=''
  perform(async()=>{const data=await call(null,key);token=key;fill(data);await next()})
 })
 body.append(form)
 show()
}
function show(){if(!box.open)box.showModal()}
function disconnect(){
 token=null;body.replaceChildren();box.close()
 perform(async()=>fill(await call(null,null)))
}
function accountFooter(){return button('Disconnect account',disconnect)}
async function toggleStar(){
 if(!token){connect(toggleStar);return}
 fill(await call(state?.starred?'unstar':'star'))
 body.replaceChildren(el('h2',state.starred?'Repository starred':'Star removed'),el('p','Saved to your GoPorted account.'),accountFooter())
 show()
}
function forkPanel(){
 body.replaceChildren(el('h2','Fork '+repo))
 if(!token){connect(forkPanel);return}
 if(state.fork?.state==='ready'){
  body.append(el('p','Your private fork is an independent Git repository. Changes do not modify the protected source.'),el('label','HTTPS remote',{for:'fork-remote'}),el('input','',{id:'fork-remote',readonly:'',value:state.fork.remote}),button('Issue 15-minute Git credential',()=>perform(async()=>{
   const data=await call('fork-token')
   const previous=body.querySelector('.fork-credential');previous?.remove()
   const area=el('section','',{class:'fork-credential'})
   const secret=el('input','',{type:'password',readonly:'',value:data.token,'aria-label':'Temporary fork credential'})
   const copy=button('Copy credential',async()=>{try{await navigator.clipboard.writeText(secret.value);copy.textContent='Copied'}catch{secret.type='text';secret.select();copy.textContent='Select and copy'}})
   area.append(el('p','Credential expires in 15 minutes. Do not save it in Git configuration or your remote URL.'),secret,copy,el('p','For Git HTTPS prompts, enter any username and the part of the token before ?expires= as the password. Use only this fork remote.'),el('code','git clone '+state.fork.remote),button('Hide credential',()=>area.remove()))
   body.append(area)
  }), 'primary'))
 }else if(state.fork?.state==='creating'){
  body.append(el('p','Fork creation is pending confirmation. A maintainer can reconcile a reservation that remains pending.'))
 }else if(state.canFork){
  body.append(el('p','Create a private, hosted copy of the default branch and its history. You can push to it using a short-lived credential. Each contributor can own up to five forks.'),button('Create private fork',()=>perform(async()=>{fill(await call('fork'));forkPanel()}),'primary'))
 }else body.append(el('p','A contributor credential with write access is required to create a hosted fork.'))
 body.append(el('p','Changes to the original repository still require the review and publishing workflow.'),accountFooter())
 show()
}
star.addEventListener('click',()=>perform(toggleStar))
fork.addEventListener('click',()=>perform(forkPanel))
box.querySelector('[data-close-social]').addEventListener('click',()=>box.close())
box.addEventListener('close',()=>{body.replaceChildren();message('')})
perform(async()=>fill(await call(null,null)))
})()
