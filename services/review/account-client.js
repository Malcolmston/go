// This file runs only on the Git account origin. The browser manages both
// the passkey and session cookie. No credentials or drafts enter web storage.
;(() => {
  'use strict'
  const profile = document.getElementById('profile')
  const workspace = document.getElementById('workspace')
  const url = new URL(location.href)
  const apiRoot = '/review/account/api/'
  const accountUrl = '/review/account'
  const repoUrl = id => accountUrl + '?repo=' + encodeURIComponent(id)
  const repoPath = id => 'repos/' + encodeURIComponent(id)
  const short = sha => sha.slice(0, 9)
  const date = ms => new Date(ms).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'})
  let user, busy = false, dirty = false

  const icons = {
    key:'M14 12a5 5 0 1 0-2-2L3 19v3h4v-3h3v-3h1z M17 6h.1',
    repo:'M5 19V5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0 0 4h12v-4 M9 7v7',
    lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
    commit:'M2 12h5 M17 12h5 M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0',
    verify:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6',
    file:'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4',
    plus:'M4 12h16 M12 4v16', download:'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
    back:'M21 12H3 M10 5l-7 7 7 7', edit:'M4 16l13-13 4 4-13 13-5 1z M14 6l4 4',
    clock:'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M12 6v6l4 2',
    branch:'M6 8v8 M6 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M6 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M18 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M6 16q12 0 12-8'
  }
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path')
    svg.setAttribute('aria-hidden','true')
    svg.setAttribute('viewBox','0 0 24 24')
    path.setAttribute('d',icons[name])
    svg.append(path)
    return svg
  }
  function el(tag, cls, ...children) {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    node.append(...children.filter(child => child != null))
    return node
  }
  const row = (...children) => el('div','row',...children)
  const bar = (...children) => el('div','bar',...children)
  const title = text => el('h1','',text)
  const heading = (text, symbol) => el('h2','row',icon(symbol),text)
  const note = text => el('p','note',text)
  const link = (label, href, cls) => Object.assign(el('a',cls,label),{href})
  function button(label, action, cls, symbol) {
    const node = el('button',cls,symbol && icon(symbol),label)
    node.type = action ? 'button' : 'submit'
    if (action) node.addEventListener('click', action)
    return node
  }
  function field(form, label, opts, help, multi = false) {
    const node = Object.assign(el(multi ? 'textarea' : 'input'), {required:true},opts)
    node.id = 'field-' + node.name
    const wrap = el('div','field',Object.assign(el('label','',label),{htmlFor:node.id}),node)
    if (help) {
      const hint = note(help)
      hint.id = node.id + '-hint'
      node.setAttribute('aria-describedby',hint.id)
      wrap.append(hint)
    }
    form.append(wrap)
    return node
  }
  const status = el('div','notice')
  const errorBox = el('div','error')
  status.setAttribute('role','status')
  errorBox.setAttribute('role','alert')
  function showError(error) {
    const message = error.name === 'NotAllowedError' || error.name === 'AbortError'
      ? 'Passkey confirmation was cancelled or timed out. Please try again.'
      : error.name === 'InvalidStateError' ? 'This passkey is already registered. Try signing in.'
      : error.message || 'Unable to complete the request.'
    errorBox.textContent = message
    if (error.status === 401 && user) errorBox.append(' ',link('Sign in again',accountUrl + '?mode=signin'))
    errorBox.scrollIntoView?.({block:'nearest'})
  }
  async function run(message, action, container = workspace) {
    if (busy) return
    busy = true
    const disabled = [...document.querySelectorAll('button:enabled,input:enabled,textarea:enabled')]
    for (const node of disabled) node.disabled = true
    errorBox.replaceChildren()
    status.textContent = message
    container.append(errorBox, status)
    try {
      await action()
    } catch (error) {
      showError(error)
    } finally {
      for (const node of disabled) node.disabled = false
      status.replaceChildren()
      busy = false
    }
  }
  function onSubmit(form, message, action) {
    form.method = 'post'
    form.addEventListener('submit', event => {
      event.preventDefault()
      run(message, action, form)
    })
  }
  async function api(path, body) {
    const opts = {credentials:'same-origin', referrerPolicy:'origin', redirect:'error', cache:'no-store', method:body ? 'POST' : 'GET'}
    if (body) {
      opts.headers = {'Content-Type':'application/json'}
      opts.body = JSON.stringify(body)
    }
    const res = await fetch(apiRoot + path, opts)
    const data = await res.json().catch(() => null)
    if (!res.ok || !data) throw Object.assign(new Error(data?.error || 'Git is unavailable. Try again shortly.'), {status:res.status})
    return data
  }

  // Use the browser's WebAuthn JSON helpers when available. Earlier browsers
  // need the binary fields converted between base64url and BufferSource.
  function decode(value) {
    return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0))
  }
  function encode(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  }
  function options(data, register) {
    const parser = register ? PublicKeyCredential.parseCreationOptionsFromJSON : PublicKeyCredential.parseRequestOptionsFromJSON
    if (parser) return parser.call(PublicKeyCredential, data)
    const result = {...data, challenge:decode(data.challenge)}
    if (register) result.user = {...data.user, id:decode(data.user.id)}
    for (const key of ['allowCredentials','excludeCredentials']) {
      if (data[key]) result[key] = data[key].map(c => ({...c, id:decode(c.id)}))
    }
    return result
  }
  async function passkey(register, data) {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      throw new Error('Open Git in a browser with passkey support to continue.')
    }
    const params = {publicKey:options(data, register)}
    const result = register ? await navigator.credentials.create(params) : await navigator.credentials.get(params)
    if (!result) throw new Error('No passkey was selected.')
    if (result.toJSON) return result.toJSON()
    const out = result.response, response = {clientDataJSON:encode(out.clientDataJSON)}
    if (register) {
      response.attestationObject = encode(out.attestationObject)
      response.transports = out.getTransports?.() || []
    } else {
      response.authenticatorData = encode(out.authenticatorData)
      response.signature = encode(out.signature)
      if (out.userHandle) response.userHandle = encode(out.userHandle)
    }
    return {id:result.id, rawId:encode(result.rawId), type:result.type, response,
      authenticatorAttachment:result.authenticatorAttachment, clientExtensionResults:result.getClientExtensionResults()}
  }

  function auth(register) {
    const method = register ? 'register' : 'login'
    const form = el('form','panel auth-form',el('div','symbol',icon('key')),
      title(register ? 'Create your Git account' : 'Sign in to GoPorted Git'),
      el('p','muted',register ? 'Choose a public handle for your commits and save a passkey on your device.' :
        'Use the passkey you saved when you created your Git account.'))
    const handle = register && field(form,'Git handle',{name:'handle',autocomplete:'username',
      autocapitalize:'none',spellcheck:false,maxLength:30,minLength:3,placeholder:'your-handle',
      pattern:'[a-zA-Z][a-zA-Z0-9\\-]{1,28}[a-zA-Z0-9]'},
      '3–30 letters, digits or hyphens. Start with a letter and end with a letter or digit.')
    if (register) form.append(note('Keep access to your passkey. You’ll need it to sign in and sign commits.'))
    const other = new URL(location.href)
    other.searchParams.set('mode', register ? 'signin' : 'signup')
    form.append(button(register ? 'Create account with passkey' : 'Sign in with passkey',null,'primary','key'),
      el('p','switch',register ? 'Already signed up? ' : 'New to GoPorted? ',
        link(register ? 'Sign in' : 'Create account',other.pathname+other.search)))
    onSubmit(form,'Confirm your passkey on this device…',async () => {
      const step = await api(method+'/options',register ? {handle:handle.value.trim().toLowerCase()} : {})
      const credential = await passkey(register,step.options)
      await api(method+'/finish',{challengeId:step.challengeId,credential})
      url.searchParams.delete('mode')
      history.replaceState(null,'',url.pathname+url.search)
      await open()
    })
    const guide = el('section','guide',heading('Your work on GoPorted','branch'))
    for (const [symbol,label,detail] of [
      ['repo','Create private repositories','Write Go code and edit files from your browser.'],
      ['commit','Sign each commit','Confirm a change with your passkey to link it to your Git handle.'],
      ['verify','Request package verification','Share a revision with maintainers and track their feedback.']
    ]) guide.append(el('div','feature',icon(symbol),el('div','',el('strong','',label),note(detail))))
    workspace.replaceChildren(el('div','auth',form,guide))
  }
  function setProfile() {
    profile.replaceChildren()
    if (!user) return
    const logout = button('Sign out',() => {
      if (!leaveEditor()) return
      run('Signing out…',async () => {
        await api('logout',{})
        dirty = false
        location.replace(accountUrl + '?mode=signin')
      },profile)
    },'plain')
    profile.append(el('span','avatar',user.handle.slice(0,1).toUpperCase()),el('strong','','@'+user.handle),logout)
  }
  function statusBadge(repo) {
    const v = repo.verification
    if (!v) return null
    const label = {pending:'In review',changes:'Changes requested',verified:'Verified'}[v.status]
    if (!label) return null
    return el('span','badge '+(v.sha===repo.sha ? v.status : ''),label + (v.sha===repo.sha ? '' : ' · older revision'))
  }
  function dashboard(repos) {
    const intro = el('div','',title('Your repositories'),note('Private Git repositories owned by @'+user.handle+'.'))
    const add = button('New repository',() => {
      form.hidden = false
      add.hidden = true
      name.focus()
    },'primary','plus')
    const form = el('form','panel padded stack',heading('Create a private repository','lock'))
    form.hidden = true
    form.append(note('You can create up to 5 private repositories.'))
    if (repos.length >= 5) {
      add.disabled = true
      add.textContent = 'Repository limit reached (5)'
    }
    const name = field(form,'Repository name',{name:'name',placeholder:'example-library',maxLength:48,
      pattern:'[A-Za-z][A-Za-z0-9\\-]{0,46}[A-Za-z0-9]',autocapitalize:'none',spellcheck:false},
      '2–48 letters, numbers or hyphens. Choose a name outside the existing package catalog.')
    const description = field(form,'Description (optional)',{name:'description',maxLength:180,required:false,placeholder:'What does your package do?'})
    form.append(row(button('Create repository',null,'primary'),button('Cancel',() => {
      form.hidden=true
      add.hidden=false
      add.focus()
    })))
    onSubmit(form,'Creating private repository…',async () => {
      const {repo} = await api('repos',{name:name.value.trim().toLowerCase(),description:description.value.trim()})
      url.search = '?repo=' + encodeURIComponent(repo.id)
      history.replaceState(null,'',repoUrl(repo.id))
      await open()
    })
    const list = el('section','panel repo-list')
    if (!repos.length) list.append(el('div','empty',el('div','symbol',icon('repo')),
      el('h2','','Create your first repository'),note('Start with an empty repository and add files as signed commits.')))
    for (const repo of repos) {
      const info = el('div','',link(repo.name,repoUrl(repo.id),'repo-name'),
        repo.description && el('p','muted',repo.description),
        el('div','meta',repo.sha ? 'main · '+short(repo.sha) : 'No commits yet',' · Updated '+date(repo.updated)))
      list.append(el('div','repo-row',icon('repo'),info,row(statusBadge(repo),el('span','badge',icon('lock'),'Private'))))
    }
    workspace.replaceChildren(bar(intro,add),form,list,link('Maintainer review',accountUrl+'/review','meta'))
  }

  function leaveEditor() {
    return !dirty || window.confirm('Discard your uncommitted changes?')
  }
  window.addEventListener('beforeunload', event => {
    if (!dirty) return
    event.preventDefault()
    event.returnValue = true
  })

  function source(path, content) {
    const code = el('code')
    if (/\.go$|^go\.mod$/.test(path)) {
      const tokens = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60[^\x60]*\x60)|\b(package|import|func|const|type|var|struct|return|if|else|switch|case|default|for|range|break|continue|fallthrough|goto|map|interface|select|defer|go|chan|true|false|nil|module|require|replace|exclude|retract|toolchain)\b|\b(\d+(?:\.\d+)*)\b/g
      let last = 0
      for (const token of content.matchAll(tokens)) {
        const cls = token[1] ? 'comment' : token[2] ? 'string' : token[3] ? 'keyword' : 'number'
        code.append(content.slice(last,token.index),el('span',cls,token[0]))
        last = token.index + token[0].length
      }
      code.append(content.slice(last))
    } else code.textContent = content
    return el('pre','source',code)
  }

  function download(path, content) {
    const href = URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
    const a = link('',href)
    a.download = path.split('/').pop()
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href),30000)
  }

  function filesPanel(repo, files) {
    const endpoint = repoPath(repo.id)
    const panel = el('section','panel')
    const work = el('div','file-work')
    const packageName = repo.name.replace(/-/g,'_')
    const reserved = /^(?:break|default|func|interface|select|case|defer|go|map|struct|chan|else|goto|package|switch|const|fallthrough|if|range|type|continue|for|import|return|var)$/
    const starters = [
      ['go.mod','module goported.com/'+repo.name+'\n\ngo 1.25.0\n'],
      ['package.go','package '+packageName+(reserved.test(packageName) ? '_pkg' : '')+'\n'],
      ['README.md','# '+repo.name+'\n\n'+repo.description+'\n']
    ]
    const add = button('New file',() => edit(),'','plus')
    const list = el('div','file-list')
    for (const path of files) {
      list.append(button(path,() => {
        if (!leaveEditor()) return
        run('Opening file…',async () => {
          const data = await api(endpoint+'?path='+encodeURIComponent(path))
          if (data.repo.sha !== repo.sha) throw new Error('This repository has changed. Reload to see the latest revision.')
          view(path,data.content)
        },panel)
      },'file-link','file'))
    }
    panel.append(el('div','panel-top',bar(heading('Files','repo'),row(icon('branch'),'main',add))),list,work)

    function start() {
      dirty = false
      work.replaceChildren()
      const choices = row()
      for (const [path,content] of starters) {
        if (!files.includes(path)) choices.append(button(path,() => edit(path,content),'','plus'))
      }
      if (choices.childElementCount) work.append(el('div','padded stack',
        el('strong','',files.length ? 'Add a starter file' : 'Make your first commit'),
        note('Review the starter code before signing each file with your passkey.'),choices))
    }
    function view(path, content) {
      dirty = false
      const downloadButton = button('Download',() => download(path,content),'','download')
      downloadButton.setAttribute('aria-label','Download '+path)
      work.replaceChildren(el('div','panel-top',bar(el('strong','',path),row(downloadButton,
        button('Edit',() => edit(path,content,true),'','edit'),button('Close',start,'plain')))),
        source(path,content))
      work.scrollIntoView?.({block:'nearest'})
    }
    function edit(path = '', content = '', existing = false) {
      if (!leaveEditor()) return
      dirty = false
      const form = el('form','padded stack',heading(existing ? 'Edit file' : 'Add a file','edit'))
      const name = field(form,'File path',{name:'path',value:path,readOnly:existing,
        autocomplete:'off',autocapitalize:'none',spellcheck:false,placeholder:'example.go'},
        !existing && 'Use a relative path without hidden files or folders.')
      const text = field(form,'Contents',{name:'content',value:content,spellcheck:false,
        autocapitalize:'none',required:false,rows:12,wrap:'off'},'Text files up to 32 KiB. Keep secrets out of commits.',true)
      const message = field(form,'Commit message',{name:'message',maxLength:160,
        placeholder:'Describe this change',value:path ? (existing ? 'Update ' : 'Add ')+path : ''})
      form.addEventListener('input',() => { dirty = true })
      form.append(note('Your passkey signs this commit in GoPorted as @'+user.handle+'.'),
        row(button('Sign and commit',null,'primary','key'),button('Cancel',() => {
          if (leaveEditor()) existing ? view(path,content) : start()
        })))
      onSubmit(form,'Confirm the commit with your passkey…',async () => {
        const change = {base:repo.sha,path:name.value.trim(),content:text.value,message:message.value.trim()}
        if (!change.path || !change.message) throw new Error('Enter a file path and a commit message.')
        if (!existing && files.includes(change.path)) throw new Error('Open this file and choose Edit to change its contents.')
        if (new Blob([change.content]).size > 32768) throw new Error('Reduce the file to 32 KiB or less.')
        const step = await api(endpoint+'/commit/options',change)
        const credential = await passkey(false,step.options)
        const result = await api(endpoint+'/commit/finish',{...change,credential,timestamp:step.timestamp,challengeId:step.challengeId})
        dirty = false
        const notice = 'Signed commit '+short(result.sha)+' as @'+user.handle+'.'
        try {
          await openRepo(repo.id,notice)
        } catch (error) {
          workspace.replaceChildren(el('p','notice',notice),errorBox,link('Reload repository',repoUrl(repo.id)))
          throw error
        }
      })
      work.replaceChildren(form)
      ;(path ? text : name).focus()
    }
    start()
    return panel
  }

  function historyPanel(repo, commits) {
    const panel = el('section','panel history-panel',el('div','panel-top',heading('Commit history','commit')))
    if (!commits.length) panel.append(el('p','padded muted','Your signed commits will appear here.'))
    for (const c of commits) {
      const proof = c.signed && link('Signed · View proof',apiRoot+repoPath(repo.id)+'/proof/'+encodeURIComponent(c.sha),'proof')
      if (proof) {
        proof.target = '_blank'
        proof.rel = 'noopener'
      }
      panel.append(el('div','commit',icon('commit'),el('div','stack',
        el('strong','',c.message),
        el('div','meta','@'+c.handle+' · '+date(c.created)+' · '+c.path),
        row(Object.assign(el('code','',short(c.sha)),{title:c.sha}),proof || null,
          c.sha===repo.verification?.sha ? statusBadge({...repo,sha:c.sha}) : null))))
    }
    return panel
  }

  function verificationPanel(repo, files, commits) {
    const v = repo.verification
    const panel = el('section','panel padded stack',heading('Package verification','verify'))
    if (v) {
      panel.append(row(statusBadge(repo),el('code','',short(v.sha))),note('Requested '+date(v.created)))
      if (v.feedback) panel.append(el('div','feedback',el('strong','','Maintainer feedback'),el('p','',v.feedback)))
      if (v.sha !== repo.sha) panel.append(note('This review applies only to '+short(v.sha)+'. Your latest commit is unverified.'))
    }
    const ready = files.includes('go.mod') && files.some(path => path.endsWith('.go') && !path.endsWith('_test.go'))
    panel.append(note('A request shares the selected revision of this private repository with GoPorted maintainers. Verification applies only to that commit and does not publish the package.'))
    if (v?.status === 'pending') {
      panel.append(note('Wait for this review to finish before submitting another revision.'))
    } else if (v && v.sha === repo.sha) {
      if (v.status === 'changes') panel.append(note('Commit your changes to request another review.'))
    } else if (!ready || !repo.sha) {
      panel.append(el('strong','','Before you request review'),
        note('Add go.mod in the repository root with module goported.com/'+repo.name+' and at least one non-test Go file.'))
    } else {
      const form = el('form','stack',row(el('strong','','Revision'),el('code','',short(repo.sha))))
      const summary = field(form,'Review notes',{name:'summary',minLength:15,maxLength:1000,rows:5,
        placeholder:'What does this package do? How can maintainers check it?'},'15–1,000 characters.',true)
      form.append(button('Request verification',null,'primary','verify'))
      onSubmit(form,'Sending review request…',async () => {
        const {verification} = await api(repoPath(repo.id)+'/verify',{sha:repo.sha,summary:summary.value.trim()})
        repo.verification = verification
        panel.replaceWith(verificationPanel(repo,files,commits))
        workspace.querySelector('.history-panel').replaceWith(historyPanel(repo,commits))
      })
      panel.append(form)
    }
    return panel
  }

  async function openRepo(id, notice) {
    const {repo, files, commits} = await api(repoPath(id))
    const header = el('div','stack',link('← Your repositories',accountUrl,'back'),
      row(title(repo.name),el('span','badge',icon('lock'),'Private')),
      repo.description ? el('p','muted',repo.description) : null,
      el('div','meta','@'+user.handle+' / '+repo.name+' · Updated '+date(repo.updated)))
    const body = el('div','repo-layout',el('div','stack',filesPanel(repo,files),historyPanel(repo,commits)),
      verificationPanel(repo,files,commits))
    workspace.replaceChildren(header,body)
    if (notice) {
      const result = el('div','notice',notice)
      result.setAttribute('role','status')
      header.after(result)
      result.scrollIntoView?.({block:'nearest'})
    }
  }

  async function open() {
    workspace.replaceChildren(status)
    try {
      const id = url.searchParams.get('repo')
      const me = await api(id ? 'me?brief=1' : 'me')
      user = me.user
      setProfile()
      if (!user) return auth(url.searchParams.get('mode')==='signup')
      if (id) return await openRepo(id)
      dashboard(me.repos)
    } catch (error) {
      workspace.replaceChildren(title('Unable to open this page'),errorBox,
        row(link('Retry',location.href),link('Your account',accountUrl)))
      throw error
    }
  }
  window.addEventListener('pageshow',event => {
    if (event.persisted) location.reload()
  })
  run('Opening your account…',open)
})()
