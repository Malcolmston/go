import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { page } from './page.mjs'

const require=createRequire(import.meta.url)
const client=readFileSync(new URL('./client.js',import.meta.url),'utf8')
let JSDOM
{
  try { ({JSDOM}=require('jsdom')) }
  catch (e) { if (e.code!=='MODULE_NOT_FOUND') throw e }
}

test('public review shell uses self-hosted scripts and no persistent credentials',()=>{
  assert.match(page(),/<script src="\/review\/client.js" defer><\/script>/)
  assert.doesNotMatch(client,/innerHTML|insertAdjacentHTML|localStorage|sessionStorage|document\.cookie/)
})

const pr=(number,parent=null)=>({
  number,parent,kind:'pull',title:'Change '+number,body:'<img src=x onerror=alert(1)>',
  state:'open',author:'alex',assignee:null,comments:0,labels:['ui'],review:'approved',reviewer:'reviewer',
  revision:4,created:1,updated:1,head:'fix-'+number,baseSha:'a'.repeat(40),sha:String(number).repeat(40)
})
const idle=()=>new Promise(resolve=>setTimeout(resolve,10))

test('stack navigation, pinned diff, in-memory sign-in and explicit merge confirmation',
  {skip:!JSDOM && 'Install the site jsdom dev dependency to run the DOM test'}, async t=>{
    const dom=new JSDOM(page(),{url:'https://git.goported.com/review/uuid/stacks',runScripts:'outside-only'})
    t.after(()=>dom.window.close())
    const {window}=dom, {document}=window
    const items=[pr(2,1),pr(1)]
    const writes=[]
    window.fetch=async (url,opts)=>{
      if (url==='/review/account/api/me?brief=1') return Response.json({user:null,repos:[]})
      const path=url.replace('/review/api/uuid','')
      if (opts.method==='POST') {
        assert.equal(opts.credentials,'omit')
        assert.equal(opts.headers.Authorization,'Bearer fixture-only')
        writes.push(JSON.parse(opts.body))
        return Response.json({item:items[0]})
      }
      if (path==='/me') {
        assert.equal(opts.headers.Authorization,'Bearer fixture-only')
        return Response.json({id:'publisher',scopes:['submissions:write','submissions:publish']})
      }
      assert.equal(opts.headers.Authorization,undefined)
      if (path==='/items') return Response.json({items,total:2})
      if (path==='/items/2') return Response.json({item:items[0],events:[]})
      if (path==='/items/2/diff') return Response.json({files:[{path:'a.go',status:'modified',patch:'-old\n+new',additions:1,deletions:1}],commits:[]})
      throw Error('Unexpected path '+path)
    }
    window.eval(client)
    await idle()
    const button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent===label)
    const link=[...document.querySelectorAll('.item-title')].find(a=>a.textContent.includes('Change 2'))
    link.click()
    await idle()
    assert.equal(window.location.pathname,'/review/uuid/pulls/2')
    assert.equal(document.querySelector('img'),null)
    assert.match(document.body.textContent,/onerror=alert/)
    document.querySelector('.compare').open=true
    await idle()
    document.querySelector('.file').open=true
    await idle()
    assert.equal(document.querySelector('.added').textContent,'+new\n')
    button('Connect account').click()
    document.querySelector('input[type=password]').value='fixture-only'
    button('Connect').click()
    await idle()
    assert.doesNotMatch(document.documentElement.outerHTML,/fixture-only/)
    button('Merge stack').click()
    assert.equal(writes.length,0)
    button('Confirm stack · #2').click()
    await idle()
    assert.deepEqual(writes,[{action:'merge-stack',revision:4,sha:'2'.repeat(40)}])
    button('Disconnect').click()
    await idle()
    assert.equal(button('Merge stack'),undefined)
  })

test('embedded PR commit opens in the parent Git workspace without a pop-up',
  {skip:!JSDOM && 'Install jsdom to exercise the frame'}, async t=>{
    const dom=new JSDOM(page(),{url:'https://git.goported.com/review/uuid/pulls/1?embed=1',runScripts:'outside-only'})
    t.after(()=>dom.window.close())
    const {window}=dom, messages=[]
    Object.defineProperty(window,'parent',{value:{postMessage:(data,origin)=>messages.push({data,origin})}})
    window.ResizeObserver=class {observe(){}}
    window.fetch=async url=>Response.json(url.endsWith('/items/1')?{item:pr(1),events:[]}:{items:[pr(1)],total:1})
    window.eval(client)
    await idle()
    assert.equal(window.document.querySelector('a[target=_blank]'),null)
    const target=[...window.document.querySelectorAll('button')].find(b=>b.textContent==='111111111')
    assert.ok(target)
    target.click()
    assert.ok(messages.some(m=>m.origin==='https://goported.com' && m.data.type==='goported-review-commit' && m.data.sha===pr(1).sha))
  })

test('embedded account links open first-party passkey sign-in and return to a contributor session',
  {skip:!JSDOM && 'Install jsdom to exercise account navigation'},async t=>{
    const dom=new JSDOM(page(),{url:'https://git.goported.com/review/uuid/pulls/1?embed=1',runScripts:'outside-only'})
    t.after(()=>dom.window.close())
    const {window}=dom,{document}=window
    window.ResizeObserver=class {observe(){}}
    const item=pr(1),requests=[]
    let user=null
    window.fetch=async (url,opts)=>{
      requests.push({url,opts})
      if (url==='/review/account/api/me?brief=1') return Response.json({user,repos:[]})
      if (url==='/review/api/uuid/items/1') return Response.json({item,events:[]})
      return Response.json({items:[item],total:1})
    }
    window.eval(client)
    await idle()
    const button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent===label)
    button('Connect account').click()
    for (const mode of ['signup','signin']) {
      const a=document.querySelector('#account a[href="/review/account?mode='+mode+'"]')
      assert.equal(a.target,'_blank')
      assert.equal(a.rel,'noopener')
      assert.equal(a.origin,'https://git.goported.com')
    }
    user={id:'test-id',handle:'alice'}
    Object.defineProperty(document,'hidden',{value:false})
    document.dispatchEvent(new window.Event('visibilitychange'))
    await idle()
    assert.equal(document.querySelector('#heading a[href="/review/account"]').textContent,'@alice')
    assert.equal(document.querySelector('#account').hidden,true)
    for (const label of ['Approve 111111111','Edit','Merge pull request']) assert.equal(button(label),undefined)
    document.querySelector('textarea').value='Thanks for fixing this!'
    button('Comment').click()
    await idle()
    const [{url,opts}]=requests.filter(r=>r.opts.method==='POST')
    assert.equal(url,'/review/api/uuid/items/1')
    assert.deepEqual(JSON.parse(opts.body),{action:'comment',revision:4,body:'Thanks for fixing this!'})
    assert.ok(requests.every(r=>r.opts.credentials==='same-origin' && !r.opts.headers.Authorization))
    user=null
    button('Refresh').click()
    await idle()
    assert.equal(button('Comment'),undefined)
    assert.ok(button('Connect account'))
  })

test('standalone review navigation stays in Git and retains the selected branch',
  {skip:!JSDOM && 'Install jsdom to exercise standalone navigation'},async t=>{
    const dom=new JSDOM(page(),{url:'https://git.goported.com/review/uuid/stacks?ref=review%2Fone',runScripts:'outside-only'})
    t.after(()=>dom.window.close())
    const {window}=dom, {document}=window
    window.fetch=async()=>Response.json({items:[],total:0})
    window.eval(client)
    await idle()
    for (const mode of ['signup','signin']) {
      const a=document.querySelector('#heading a[href="/review/account?mode='+mode+'"]')
      assert.equal(a.target,'')
    }
    const tabs=[...document.querySelectorAll('#tabs a')]
    assert.deepEqual(tabs.map(a=>a.textContent),['Code','Issues','Pull requests','Stacked merges','CI/CD','Commits','Branches & tags'])
    assert.equal(tabs[0].origin,'https://git.goported.com')
    assert.equal(new URL(tabs[0].href).searchParams.get('ref'),'refs/heads/review/one')
    assert.equal(document.querySelector('#tabs [aria-current=page]').textContent,'Stacked merges')
    tabs.find(a=>a.textContent==='Issues').click()
    await idle()
    assert.equal(window.location.pathname,'/review/uuid/issues')
    assert.equal(new URL(window.location.href).searchParams.get('ref'),'review/one')
    assert.equal(document.querySelector('#tabs [aria-current=page]').textContent,'Issues')
  })
