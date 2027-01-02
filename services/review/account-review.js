// The maintainer credential lives only in this page, never in account storage.
(() => {
  'use strict'
  const root=document.querySelector('#workspace')
  const profile=document.querySelector('#profile')
  const error=document.createElement('p')
  error.setAttribute('role','alert')
  root.before(error)
  let token='',busy=false
  function node(tag,text='',className='') {
    const n=document.createElement(tag)
    n.textContent=text
    n.className=className
    return n
  }
  async function run(fn) {
    if (busy) return
    error.textContent=''
    busy=true
    root.inert=true
    root.setAttribute('aria-busy','true')
    try { await fn() } catch(e) { error.textContent=e.message; error.scrollIntoView({block:'nearest'}) }
    finally { busy=false;root.inert=false;root.removeAttribute('aria-busy') }
  }
  function button(label,action,css='') {
    const b=node('button',label,css)
    b.type='button'
    b.onclick=()=>run(action)
    return b
  }
  async function api(path='',data) {
    const response=await fetch('/review/account/api/review'+path,{
      method:data?'POST':'GET',cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'origin',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:data?JSON.stringify(data):undefined
    })
    const result=await response.json()
    if (!response.ok) throw Error(result.error||'Review unavailable.')
    return result
  }
  function login() {
    token=''
    profile.replaceChildren()
    const form=node('form','','panel padded stack')
    const secret=node('input')
    secret.type='password'
    secret.required=true
    secret.autocomplete='off'
    secret.maxLength=504
    secret.id='review-token'
    const label=node('label','Maintainer token')
    label.htmlFor=secret.id
    form.append(node('h1','Package review'),node('p','Use a credential with submissions:review. It stays in memory until you disconnect or leave this page.','muted'),
      label,secret,node('button','View pending requests','primary'))
    form.onsubmit=e=>{
      e.preventDefault()
      run(async()=>{
        token=secret.value.trim()
        secret.value=''
        try { await queue() } catch(e) {token='';throw e}
      })
    }
    root.replaceChildren(form)
  }
  async function queue(message='') {
    const {requests}=await api()
    profile.replaceChildren(button('Disconnect',login))
    root.replaceChildren(node('h1','Package review'),node('p',message||'Review a signed revision. Verification does not publish a module.','muted'))
    if (!requests.length) root.append(node('p','No packages are waiting for review.','panel padded'))
    for (const item of requests) {
      const entry=node('section','','panel padded stack')
      entry.append(node('h2','@'+item.handle+'/'+item.name),node('code',item.sha),
        node('p',item.summary),button('Review revision',()=>openRequest(item.id)))
      root.append(entry)
    }
  }
  async function openRequest(id) {
    const endpoint='/'+encodeURIComponent(id)
    const {request:item,files,verified}=await api(endpoint)
    const summary=node('section','','panel padded stack')
    summary.append(node('h1','@'+item.handle+'/'+item.name),node('code',item.sha),
      node('strong',verified?'Passkey signature verified':'Signature could not be verified'),
      node('p',item.summary))
    const paths=node('div','','row')
    const file=node('section','','panel stack')
    for (const path of files) paths.append(button(path,async()=>{
      const data=await api(endpoint+'?path='+encodeURIComponent(path))
      if (item.sha!==data.sha) throw Error('Revision changed. Reload this request.')
      file.replaceChildren(node('h2',path,'panel-top'),node('pre',data.content,'source'))
    }))
    summary.append(paths)
    const feedback=node('textarea')
    feedback.id='feedback'
    feedback.maxLength=1000
    feedback.rows=4
    const label=node('label','Feedback for the owner')
    label.htmlFor=feedback.id
    const panel=node('div','','panel padded stack')
    const actions=node('div','','row')
    for (const [status,text] of [['changes','Request changes'],['verified','Verify revision']]) {
      if (!verified && status==='verified') continue
      actions.append(button(text,async()=>{
        if (status==='changes' && !feedback.value.trim()) throw Error('Explain what the owner needs to change.')
        if (!confirm(text+' for '+item.name+' at '+item.sha.slice(0,12)+'?')) return
        await api(endpoint,{sha:item.sha,status,feedback:feedback.value.trim()})
        await queue('Decision recorded for '+item.name+' at '+item.sha.slice(0,12)+'.')
      },status==='verified'?'primary':''))
    }
    panel.append(label,feedback,node('p','The owner will see your decision and feedback. Publication requires separate approval.','muted'),actions)
    root.replaceChildren(button('Back to queue',()=>queue()),summary,file,panel)
  }
  login()
})()
