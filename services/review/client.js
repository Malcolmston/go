(() => {
'use strict'
const [, , repo] = location.pathname.split('/')
if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(repo)) return
const query = new URLSearchParams(location.search)
const embedded = query.get('embed') === '1'
const ref = query.get('ref') || ''
const base = '/review/' + repo + '/'
const endpoint = '/review/api/' + repo
const code = '/repo/' + repo
const titles = {issues:'Issues', pulls:'Pull requests', stacks:'Stacks'}
const $ = id => document.getElementById(id)
const content = $('workspace')
let actor, token, section, number, items = [], detail, busy = false, generation = 0
let search = '', filter = 'open', loadedPages = 1, total = 0
const can = scope => actor?.scopes.includes('submissions:' + scope)
const editor = x => can('publish') || (can('write') && x.author === actor.id)
const isPR = x => x.kind === 'pull'
const byNumber = n => items.find(x => x.number === n)
const short = sha => String(sha || '').slice(0,9)

function el(tag, props, ...kids) {
  const node = document.createElement(tag)
  if (typeof props === 'string') node.className = props
  else for (const [key,value] of Object.entries(props || {})) {
    if (value === false || value == null) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value === true ? '' : String(value))
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) node.append(kid)
  return node
}
const div = (cls, ...kids) => el('div', cls, ...kids)
const text = (value, cls='muted') => el('span', cls, value)
const btn = (name, onclick, cls='') => el('button', {type:'button',class:cls,onclick},name)
const submit = name => el('button',{class:'primary',type:'submit'},name)
function commitLink(sha) {
  if (!/^[a-f0-9]{40}$/.test(sha)) return text(short(sha))
  if (embedded) return btn(short(sha),()=>notify('commit',{sha}),'small ghost')
  return el('a',{href:code+'?ref='+sha},short(sha))
}
const field = (title, control) => el('label','field',title,control)
const input = (name, value='', opts={}) => el('input',{name,value,...opts})
const area = (value='', rows=4, placeholder='', max=6000) => el('textarea',{name:'body',rows,placeholder,maxlength:max},value)
const option = (value, label) => el('option',{value},label)
function select(name, options, value='') {
  const s = el('select',{name},options)
  if (value !== '' && value != null) s.value=String(value)
  return s
}
const form = (handler,...kids) => el('form',{onsubmit:e=>{e.preventDefault(); handler(new FormData(e.currentTarget))}},...kids)
const iconPaths = {
  issues:'M19 10a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  pulls:'M4 6v8 M6 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M6 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M16 14V7q0-3-3-3h-3 M13 1l-3 3 3 3',
  stacks:'M1 6l9-5 9 5-9 5z M1 10l9 5 9-5 M1 14l9 5 9-5',
  comment:'M2 3h16v11H9l-5 4v-4H2z', search:'M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0M13 13l5 5',
  code:'M6 5l-5 5 5 5 M14 5l5 5-5 5 M12 2L8 18',
  done:'M19 10a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M6 10l3 3 5-6',
  person:'M14 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 18a8 6 0 0 1 16 0'
}
function icon(name) {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 20 20')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',iconPaths[name])
  svg.append(path)
  return svg
}
function notify(type,fields={}) {
  if (!embedded || parent === window) return
  for (const origin of ['https://goported.com','https://www.goported.com']) parent.postMessage({type:'goported-review-'+type,...fields},origin)
}
function url(tab,n) {
  return base+tab+(n?'/'+n:'')+(query.size?'?'+query:'')
}
function go(tab,n) {
  history.pushState(null,'',url(tab,n))
  navigate()
}
function link(tab,n,title,cls='') {
  return el('a',{class:cls,href:url(tab,n),onclick:e=>{
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return
    e.preventDefault()
    go(tab,n)
  }},title)
}
function date(ms) {
  const time=new Date(ms)
  return el('time',{datetime:time.toISOString(),title:time.toLocaleString()},time.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}))
}
function error(e) {
  $('alerts').replaceChildren(div('alert',text(e.message || 'Request failed',''),btn('Dismiss',()=>$('alerts').replaceChildren(),'ghost')))
}
function clear() {
  $('alerts').replaceChildren()
  $('notice').replaceChildren()
}
async function request(url,data,bearer) {
  const headers={Accept:'application/json'}
  if (bearer) headers.Authorization='Bearer '+bearer
  if (data) headers['Content-Type']='application/json'
  const r=await fetch(url,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,
    credentials:bearer?'omit':'same-origin',referrerPolicy:'origin',redirect:'error',cache:'no-store'})
  const result=await r.json().catch(()=>null)
  if (!r.ok || !result) throw Error(result?.error || 'Cannot complete this request ('+r.status+').')
  return result
}
function api(path,data,bearer=data ? token : undefined) {
  return request(endpoint+path,data,bearer)
}
async function contributor() {
  if (token) return actor
  try {
    const {user}=await request('/review/account/api/me?brief=1')
    if (user) return {id:'@'+user.handle,scopes:['submissions:read','submissions:write']}
  } catch {
    // Public discussions remain readable if the account service is unavailable.
  }
  return null
}
function accountLink(label,mode) {
  const href='/review/account'+(mode?'?mode='+mode:'')
  return el('a',{href,...(embedded?{target:'_blank',rel:'noopener'}:{})},label)
}
function signInLinks() {
  return div('actions',accountLink('Sign in','signin'),accountLink('Create account','signup'))
}
async function perform(task) {
  if (busy) return
  const started=generation
  busy=true
  clear()
  document.body.classList.add('busy')
  try {await task(started)}
  catch(e) {if (started===generation) error(e)}
  finally {busy=false;document.body.classList.remove('busy')}
}
function account() {
  const box=$('account')
  box.hidden=!box.hidden
  if (box.hidden) {box.replaceChildren();return}
  const pwd=el('input',{name:'auth',type:'password',autocomplete:'off',required:true,placeholder:'GoPorted API token',maxlength:504})
  const login=form(fd=>perform(async()=>{
    const key=String(fd.get('auth')).trim()
    pwd.value=''
    if (!key) throw Error('Enter a GoPorted API token.')
    const principal=await api('/me',null,key)
    actor=principal
    token=key
    box.replaceChildren()
    box.hidden=true
    await load()
  }),field('GoPorted token',pwd),div('actions',submit('Connect'),btn('Cancel',account)))
  login.setAttribute('autocomplete','off')
  login.setAttribute('method','post')
  box.replaceChildren()
  if (!actor) {
    box.append(signInLinks(),el('p','','Use a passkey to open issues, comment and propose changes.'))
  }
  box.append(login,el('p','','API tokens stay in memory until you disconnect or leave this page.'))
  if (actor) pwd.focus()
  else box.querySelector('a').focus()
}
function heading() {
  const auth=token ? div('actions',text(actor.id,''),btn('Disconnect',()=>{token=actor=null;load()},'small')) :
    actor ? div('actions',accountLink(actor.id),btn('Use API token',account,'small')) :
    div('actions',embedded?null:signInLinks(),btn('Connect account',account,'small'))
  $('heading').replaceChildren(
    embedded ? el('strong','',titles[section]) :
      div('project-heading',
        div('project-title',el('span',{class:'project-symbol','aria-hidden':true},repo.slice(0,2).toUpperCase()),
          el('h1','',el('a',{href:'/browse'},'GoPorted'),text(' / ','project-slash'),el('a',{href:code},repo)),el('span','project-public','Public')),
        text('goported.com/'+repo,'project-module')),auth)
  if (!embedded) {
    const repositoryView=(view,label)=>{
      const params=new URLSearchParams({view})
      if(ref) params.set('ref','refs/heads/'+ref)
      return el('a',{href:code+'?'+params},label)
    }
    $('tabs').replaceChildren(repositoryView('tree','Code'))
    for (const [tab,name] of Object.entries(titles)) {
      const a=link(tab,null,tab==='stacks'?'Stacked merges':name)
      if (section===tab) a.setAttribute('aria-current','page')
      $('tabs').append(a)
    }
    $('tabs').append(el('a',{href:'/ci'},'CI/CD'),repositoryView('commits','Commits'),repositoryView('refs','Branches & tags'))
  }
}
function navigate() {
  const parts=location.pathname.split('/')
  section=Object.hasOwn(titles,parts[3])?parts[3]:'issues'
  number=Number(parts[4])||null
  filter='open'
  search=''
  loadedPages=1
  notify('location',{section,...(number?{number}:{})})
  load()
}
async function load() {
  const id=++generation
  clear()
  heading()
  document.title=(number?'#'+number+' · ':'')+titles[section]+' · '+repo+' · GoPorted Git'
  content.replaceChildren(el('p','','Loading '+titles[section].toLowerCase()+'…'))
  try {
    const [first,selected,principal]=await Promise.all([api('/items'),number?api('/items/'+number):null,contributor()])
    const records=[...first.items]
    for (let page=2;page<=loadedPages && records.length<first.total;page++) {
      const result=await api('/items?page='+page)
      records.push(...result.items)
      if (!result.items.length || id!==generation) break
    }
    if (id!==generation) return
    if (!token && actor?.id!==principal?.id) {
      actor=principal
      $('account').hidden=true
      $('account').replaceChildren()
      heading()
    }
    items=records
    total=first.total
    detail=selected
    if (detail && (isPR(detail.item)?'pulls':'issues')!==section) {
      section=isPR(detail.item)?'pulls':'issues'
      history.replaceState(null,'',url(section,number))
      notify('location',{section,number})
      heading()
    }
    if (detail) renderItem()
    else renderList()
  } catch(e) {
    if (id!==generation) return
    content.replaceChildren(btn('Try again',load))
    error(e)
  }
}

function labels(x) {
  return (x.labels||[]).map(s=>text(s,'tag'))
}
function badge(x) {
  const state=x.state!=='open'?x.state : isPR(x)?(x.draft?'draft':x.review):'open'
  const labels={open:'Open',pending:'In review',changes:'Changes requested',approved:'Approved',draft:'Draft',merged:'Merged',merging:'Merging',closed:'Closed'}
  return text(labels[state]||state,'pill '+(Object.hasOwn(labels,state)?state:''))
}
function linked(x) {
  const n=x.number
  return link(isPR(x)?'pulls':'issues',n,'#'+n+' '+x.title,'item-title')
}
function row(x) {
  const tab=isPR(x)?'pulls':'issues'
  return el('li','item',icon(x.state==='open'?tab:'done'),div('grow',
    div('line',linked(x),labels(x)),div('meta',x.author,' · ',date(x.created),
      x.parent?' · stacked on #'+x.parent:null,x.fixes?' · fixes #'+x.fixes:null,
      x.assignee?' · assigned to '+x.assignee:null)),
    div('end',badge(x),text(x.comments||0,'count'),icon('comment')))
}
// A pull may have several descendants. Preserve sibling branches as separate paths.
function stackList(rows) {
  const grouped=new Map()
  const byId=new Map(items.filter(isPR).map(x=>[x.number,x]))
  for (const x of rows) {
    const chain=[x],seen=new Set([x.number])
    let top=x
    while (byId.has(top.parent) && !seen.has(top.parent)) {
      top=byId.get(top.parent)
      seen.add(top.number)
      chain.unshift(top)
    }
    const key=top.parent || top.number
    if (!grouped.has(key)) grouped.set(key,new Map())
    chain.forEach(y=>grouped.get(key).set(y.number,y))
  }
  return [...grouped].map(([root,group])=>{
    const branches=[...group.values()]
    const open=branches.filter(x=>x.state==='open')
    return el('section','panel stack',div('panel-title',icon('stacks'),link('pulls',root,'Stack #'+root),text(open.filter(x=>x.review==='approved').length+' of '+open.length+' open approved')),el('ol','',branches.map(row)))
  })
}
function renderList() {
  const pr=section!=='issues', stacks=section==='stacks'
  const matches=items.filter(x=>isPR(x)===pr)
  const list=div('')
  const q=input('search',search,{type:'search',placeholder:'Search title, label, author or #number','aria-label':'Search '+titles[section]})
  const tabs=div('filters')
  function redraw() {
    const active=x=>filter==='all'||(filter==='open'?['open','merging'].includes(x.state):x.state===filter)
    const connected=new Set(matches.filter(x=>x.parent && active(x)).map(x=>x.parent))
    const shown=matches.filter(x=>active(x) && (!stacks || connected.has(x.number) || (x.parent && (!byNumber(x.parent) || active(byNumber(x.parent))))) &&
      ['#'+x.number,x.title,x.author,x.assignee,x.head,...x.labels].join(' ').toLowerCase().includes(search.toLowerCase().trim()))
    tabs.replaceChildren(...['open','closed',...(pr?['merged']:[]),'all'].map(f=>{
      const b=btn(f[0].toUpperCase()+f.slice(1),()=>{filter=f;redraw()},'ghost')
      b.setAttribute('aria-pressed',String(f===filter))
      return b
    }))
    const empty=search || filter!=='open' ? ['No matches','Try another search or change the status filter.'] :
      stacks?['No open stacks','Choose a parent pull request when opening a dependent change.'] :
      pr?['No open pull requests','Compare a branch with main or stack it on an open pull request.']:
      ['No open issues','Open an issue to report a bug, propose a feature or track work.']
    list.replaceChildren(...(shown.length ? stacks?stackList(shown):[el('ul','panel',shown.map(row))]:
      [div('panel empty',icon(section),el('h2','',empty[0]),el('p','',empty[1]))]))
  }
  q.addEventListener('input',()=>{search=q.value;redraw()})
  const add=btn(pr?'New pull request':'New issue',()=>can('write')?edit(null,null):account(),'primary')
  const toolbar=div('toolbar',div('search',icon('search'),q),btn('Refresh',load),
    can('publish')&&pr?btn('New branch',branchForm):null,!actor||can('write')?add:null)
  content.replaceChildren(toolbar,tabs,list)
  if (items.length<total) content.append(btn('Load more ('+items.length+' of '+total+')',()=>{loadedPages++;load()},'more'))
  if (!actor) content.append(el('p','help','Sign in to contribute. Discussions and code reviews are public.'))
  redraw()
}
async function branches() {
  return (await api('/branches')).branches
}
function branchForm() {
  perform(async id=>{
    const refs=await branches()
    if (id!==generation) return
    const from=select('from',refs.map(x=>option(x.name,x.name)),'main')
    const name=input('name','',{required:true,placeholder:'fix-parser',maxlength:100})
    const panel=form(fd=>perform(async current=>{
      const branch='review/'+String(fd.get('name')).trim().replace(/^review\//,'')
      await api('/branches',{name:branch,from:fd.get('from')})
      if (current!==generation) return
      renderList()
      $('notice').textContent='Created '+branch+'. Push your commits through the protected maintainer workflow before opening a pull request.'
    }),el('h2','','Create a review branch'),field('Start from',from),field('Branch name',div('join',el('code','','review/'),name)),
    div('actions',submit('Create branch'),btn('Cancel',load)))
    content.replaceChildren(div('panel pad',panel))
    name.focus()
  })
}
function picker(name,kind,skip,initial) {
  const eligible=items.filter(x=>x.kind===kind && x.state==='open' && x.number!==skip)
  return select(name,[option('','None'),...eligible.map(x=>option(x.number,'#'+x.number+' '+x.title))],initial)
}
function edit(x,parent) {
  const pr=x ? isPR(x) : section!=='issues'
  perform(async id=>{
    const isNew=!x
    const refs=pr&&isNew ? (await branches()).filter(b=>b.name!=='main') : []
    if (id!==generation) return
    const assignee=input('assignee',x?.assignee||'',{maxlength:100,placeholder:'GoPorted username'})
    const title=input('title',x?.title||'',{required:true,maxlength:160,placeholder:'A short, descriptive title'})
    const desc=area(x?.body||'',7,pr?'What changed and how did you test it?':'What happened? Include the steps to reproduce.',12000)
    const parentPicker=picker('parent','pull',null,parent?.number)
    if (parent && !parentPicker.value) {
      parentPicker.add(option(parent.number,'#'+parent.number+' '+parent.title))
      parentPicker.value=String(parent.number)
    }
    const head=select('head',[option('','Select a branch'),...refs.map(b=>option(b.name,b.name+' · '+short(b.sha)))],refs.some(b=>b.name===ref)&&ref!==parent?.head?ref:'')
    head.required=true
    const msg=pr?'pull request':'issue'
    const save=submit(isNew?'Open '+msg:'Save changes')
    if (pr&&isNew&&!refs.length) save.disabled=true
    const panel=form(fd=>perform(async current=>{
      const changes={title:fd.get('title').trim(),body:fd.get('body').trim(),labels:[...new Set(fd.get('labels').split(',').map(s=>s.trim()).filter(Boolean))],assignee:fd.get('assignee').trim()||null}
      if (!changes.title) throw Error('Enter a title.')
      if (changes.labels.length>10 || changes.labels.some(s=>s.length>30)) throw Error('Use up to 10 labels of 30 characters each.')
      if (isNew) {
        changes.kind=pr?'pull':'issue'
        if (pr) Object.assign(changes,{head:fd.get('head'),parent:Number(fd.get('parent'))||null,fixes:Number(fd.get('fixes'))||null,draft:fd.has('draft')})
      } else Object.assign(changes,{action:'edit',revision:x.revision})
      const result=await api('/items'+(isNew?'':'/'+x.number),changes)
      notify('updated')
      if (current!==generation) return
      if (isNew) go(pr?'pulls':'issues',result.item.number)
      else await load()
    }),el('h2','',(isNew?'New ':'Edit ')+msg),
      pr&&isNew?div('pair',field('Source branch',head),field('Stack on pull request',parentPicker)):null,
      pr&&isNew?el('p','hint',refs.length?'Start from main or a branch containing the parent’s reviewed commits.':'Create and push a feature branch before opening a pull request.'):null,
      field('Title',title),field('Description',desc),
      div('pair',field('Labels',input('labels',x?.labels.join(', ')||'',{placeholder:'bug, parser, priority'})),field('Assignee',assignee)),
      pr&&isNew?div('pair',field('Close issue on merge',picker('fixes','issue')),el('label','check',input('draft','1',{type:'checkbox'}),'Open as a draft')):null,
      el('p','hint',pr&&!isNew?'Editing this pull request resets approval.':'This discussion is public. Keep secrets and private reports out of it.'),
      div('actions',save,btn('Cancel',load)))
    content.replaceChildren(div('panel pad',panel))
    title.focus()
  })
}

function parentChain(x) {
  const chain=[x], seen=new Set([x.number])
  let p=x
  while (p.parent && !seen.has(p.parent)) {
    p=byNumber(p.parent)
    if (!p || p.state==='merged') break
    seen.add(p.number)
    chain.unshift(p)
  }
  return chain
}
function actionsFor(x) {
  const actions=div('actions')
  const pr=isPR(x), active=x.state==='open'
  if (active && can('write') && pr) actions.append(btn('Stack a pull request',()=>edit(null,x)))
  if (editor(x) && active) {
    actions.append(btn('Edit',()=>edit(x)))
    if (pr) {
      if (x.draft) actions.append(btn('Mark ready',()=>mutate(x,'ready')))
      actions.append(btn('Sync commits',()=>mutate(x,'sync')))
    }
    actions.append(btn('Close',()=>mutate(x,'close')))
  }
  if (editor(x) && x.state==='closed') actions.append(btn('Reopen',()=>mutate(x,'reopen')))
  return actions
}
function mutate(x,action,body='') {
  perform(async id=>{
    const data={action,revision:x.revision}
    if (['changes','comment','approve'].includes(action)) data.body=body
    if (['merge','merge-stack','approve','changes'].includes(action)) data.sha=x.sha
    const result=await api('/items/'+x.number,data)
    notify('updated')
    if (id!==generation) return
    await load()
    if (result.item?.state==='merged' && action.startsWith('merge')) $('notice').textContent='Merged into main at '+short(x.sha)+'.'
  })
}
function mergePanel(x) {
  const chain=parentChain(x)
  const bottom=chain[0], missing=bottom.parent && !byNumber(bottom.parent)
  const mergeAll=chain.length>1 || missing
  const eligible=chain.every(p=>!p.draft && p.review==='approved' && ['open','merging'].includes(p.state))
  const panel=div('panel pad')
  const title=mergeAll?'Merge stack':'Merge pull request'
  function confirm() {
    panel.replaceChildren(el('h2','','Confirm '+(mergeAll?'stack merge':'merge')),
      el('p','','Fast-forward main to ',el('code','',x.sha),' including these changes in order.'),
      el('ol','checklist',chain.map(p=>el('li','',linked(p),' · ',el('code','',short(p.sha))))),
      div('actions',btn('Confirm '+(mergeAll?'stack':'merge')+' · #'+x.number,()=>mutate(x,mergeAll?'merge-stack':'merge'),'primary'),
        btn('Cancel',normal)))
  }
  function normal() {
    const action=btn(x.state==='merging'?'Retry merge':title,confirm,'primary')
    action.disabled=!eligible || Boolean(missing)
    panel.replaceChildren(el('h2','','Merge into main'),
      el('p','',missing?'Load the parent pull request before merging.':!eligible?'Each pull request needs independent approval and must be ready.':
        mergeAll?'Merge all '+chain.length+' open pull requests through #'+x.number+' in one fast-forward.':
        'Fast-forward main to this reviewed commit.'),
      can('publish')? action:el('p','hint','A maintainer with publish access can complete the merge.'))
  }
  normal()
  return panel
}
function patchFile(file) {
  const summary=el('summary','',el('code','',file.path),text(file.status,'tag'),
    text('+'+(file.additions??0),'add'),text('−'+(file.deletions??0),'del'))
  const body=el('details','file',summary)
  body.addEventListener('toggle',()=>{
    if (!body.open || body.childElementCount>1) return
    if (!file.patch) {body.append(el('p','pad','No text preview. Check the source commits for this file.'));return}
    const pre=el('pre',{tabindex:'0','aria-label':'Changes to '+file.path})
    for (const line of file.patch.split('\n')) {
      const cls=line.startsWith('@@')?'hunk':line.startsWith('+')?'added':line.startsWith('-')?'removed':''
      pre.append(text(line+'\n',cls))
    }
    body.append(pre)
  })
  return body
}
function diffPanel(x) {
  const panel=el('details','panel compare',el('summary','','Files changed'))
  panel.addEventListener('toggle',async()=>{
    if (!panel.open || panel.childElementCount>1) return
    const view=div('pad','Comparing pinned commits…')
    panel.append(view)
    try {
      const diff=await api('/items/'+x.number+'/diff')
      view.replaceChildren(el('h3','',diff.commits.length+' commits · '+diff.files.length+' files'),
        el('ul','commits',diff.commits.map(c=>el('li','',commitLink(c.sha),text(c.message)))),
        diff.truncated?el('p','warning','This preview is partial. Review the full changes in Git before approval.'):text(''),
        ...diff.files.map(patchFile))
    } catch(e) {
      view.replaceChildren(text(e.message),btn('Try again',()=>{view.remove();panel.open=false;panel.open=true}))
    }
  })
  return panel
}
function discussion(x,events) {
  const entries=events.map(evt=>{
    const labels={comment:'commented',approve:'approved',changes:'requested changes',edit:'edited',ready:'marked ready',close:'closed',reopen:'reopened',sync:'updated commits',merge:'merged','merge-stack':'merged the stack'}
    return el('li','event',div('line',el('strong','',evt.actor),text(labels[evt.action]||String(evt.action).replaceAll('_',' ')),date(evt.created)),
      evt.body?div('prose',evt.body):null)
  })
  const panel=div('panel pad',el('h2','','Discussion'),entries.length ? el('ol','timeline',entries) : el('p','','No activity yet.'))
  if (!actor) {panel.append(btn('Connect to participate',account));return panel}
  if (x.state==='merging') return panel
  const comment=can('write') || can('review') || can('publish')
  const review=isPR(x) && x.state==='open' && !x.draft && x.author!==actor.id && can('review')
  if (!review&&!comment) return panel
  const body=area('',4,review?'Comment on the code or explain a requested change.':'Write a public comment.')
  const actions=div('actions')
  if (comment) actions.append(btn('Comment',()=>mutate(x,'comment',body.value)))
  if (review) actions.append(btn('Request changes',()=>mutate(x,'changes',body.value)),btn('Approve '+short(x.sha),()=>mutate(x,'approve',body.value),'primary'))
  panel.append(field(review?'Review this change':'Add a comment',body),actions)
  if (isPR(x)&&x.author===actor.id&&x.state==='open') panel.append(el('p','hint','Another reviewer must approve your pull request.'))
  return panel
}
function renderItem() {
  const {item:x,events}=detail
  const pr=isPR(x), tab=pr?'pulls':'issues'
  const intro=div('intro',div('bar',link(tab,null,'← '+titles[tab]),btn('Refresh',load,'small')),
    el('h2','detail-title',x.title,' ',text('#'+x.number)),
    div('line',badge(x),text(x.author),' · ',date(x.created),labels(x)),actionsFor(x))
  const layout=div('columns')
  const body=div('thread',div('panel pad prose',x.body||text('No description provided.')))
  const side=el('aside','thread')
  if (pr) {
    const chain=parentChain(x)
    const children=items.filter(y=>y.parent===x.number)
    const context=div('panel pad',el('h2','','Branches'),el('code','',x.head),
      div('line',commitLink(x.sha),text('→'),x.parent?link('pulls',x.parent,'#'+x.parent):text('main',''),
        commitLink(x.baseSha)))
    if (x.reviewer) context.append(el('p','hint','Reviewed by '+x.reviewer))
    if (x.parent || children.length) {
      context.append(el('h3','','Stack'),el('ol','chain',[...chain,...children].map(y=>
        el('li',y.number===x.number?'current':'',linked(y),badge(y)))))
    }
    side.append(context)
    body.append(diffPanel(x))
    if (['open','merging'].includes(x.state)) side.append(mergePanel(x))
  }
  const links=pr?[]:items.filter(y=>y.fixes===x.number).map(y=>el('li','',linked(y)))
  const metadata=div('panel pad',el('h2','','Assignee'),div('line',icon('person'),x.assignee||text('Unassigned')))
  if (x.fixes) metadata.append(el('h3','','Linked issue'),link('issues',x.fixes,'#'+x.fixes+' '+(byNumber(x.fixes)?.title||'')))
  if (links.length) metadata.append(el('h3','','Linked pull requests'),el('ul','chain',links))
  if (items.length<total) metadata.append(btn('Load more linked items',()=>{loadedPages++;load()},'more'))
  side.append(metadata)
  body.append(discussion(x,events))
  layout.append(body,side)
  content.replaceChildren(intro,layout)
}
document.querySelector('header').hidden=embedded
$('tabs').hidden=embedded
document.body.classList.toggle('embedded',embedded)
if (embedded) {
  window.addEventListener('message', event=>{
    if (event.source!==parent || !['https://goported.com','https://www.goported.com'].includes(event.origin)) return
    const target=event.data
    if (target?.type!=='goported-review-open' || typeof target.section!=='string' || !Object.hasOwn(titles,target.section)) return
    const n=target.number??null
    if (n!==null && (!Number.isSafeInteger(n) || n<1 || n>999999999 || target.section==='stacks')) return
    if (section===target.section && number===n) return
    history.replaceState(null,'',url(target.section,n))
    navigate()
  })
  new ResizeObserver(()=>notify('height',{height:Math.ceil(document.body.getBoundingClientRect().height)})).observe(document.body)
}
// Embedded sign-in opens the first-party account page in a separate tab.
document.addEventListener('visibilitychange',async()=>{
  if (document.hidden || token || busy) return
  const current=generation
  const principal=await contributor()
  if (!token && current===generation && actor?.id!==principal?.id) load()
})
window.addEventListener('popstate',navigate)
navigate()
})()
