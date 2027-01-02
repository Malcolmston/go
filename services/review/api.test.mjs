import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {api} from './api.mjs'

const [a,b,c,d,e]=['a','b','c','d','e'].map(v=>v.repeat(40))
function setup(t) {
  const database=new DatabaseSync(':memory:')
  database.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
  t.after(()=>database.close())
  const DB={
    prepare:query=>({bind:(...values)=>{
      const statement=database.prepare(query)
      return {first:()=>statement.get(...values),all:()=>({results:statement.all(...values)})}
    }}),
    async batch(ops){
      database.exec('BEGIN')
      try{const rows=ops.map(op=>op.all());database.exec('COMMIT');return rows}
      catch(err){database.exec('ROLLBACK');throw err}
    }
  }
  const tips={main:a,one:b,two:c,three:d}
  const updates=[]
  const git={
    async tip(_,repo,head){return tips[head]},
    async assertForward(_,repo,base,head){if(!tips.main||head<=base)throw Object.assign(new Error('Divergent'),{status:409})},
    async advance(_,repo,base,head){assert.equal(tips.main,base);updates.push([base,head]);tips.main=head},
    async compare(_,repo,base,head){return {base,head,files:[]}},
    async createBranch(_,repo,branch,from){tips[branch]=from},
    async branches(){return Object.entries(tips).map(([name,sha])=>({name,sha}))}
  }
  const actors={writer:['write'],reviewer:['review'],owner:['publish','write','review'],reader:['read']}
  async function call(path,data,id='writer',response=data?200:200,name='uuid') {
    const req=new Request('https://git.goported.com/review/api/'+name+'/'+path,
      data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{})
    const auth=id?async()=>({id,scopes:actors[id].map(s=>'submissions:'+s)}):undefined
    const r=await api(req,{DB},git,auth), obj=await r.json()
    assert.equal(r.status,response,path+' '+JSON.stringify(obj).slice(0,230))
    return obj
  }
  const add=async (fields,id='writer')=>(await call('items',{title:'Review',kind:fields.head?'pull':'issue',...fields},id,201)).item
  const item=async n=>(await call('items/'+n)).item
  const act=async (row,action,id='writer',extra={},code=200)=>(await call('items/'+row.number,
    {revision:row.revision,sha:row.sha,action,...extra},id,code)).item
  const approve=row=>act(row,'approve','reviewer')
  return {database,item,add,act,approve,tips,updates,call,git}
}

test('per-repo numbers, comments, labels, edit, reopen and stale writes',async t=>{
  const {add,act,call}=setup(t)
  const row=await add({title:'Bug',body:'Details',labels:['Bug','bug'],assignee:'jim'})
  assert.deepEqual(row.labels,['bug'])
  await call('items/1',null,'reader',404,'react')
  const next=await act(row,'comment','reviewer',{body:'Reproduced'})
  assert.equal(next.comments,1)
  await act(row,'close','writer',{},409)
  await act(next,'close','reader',{},403)
  const closed=await act(next,'close')
  assert.equal(closed.state,'closed')
  const reopened=await act(closed,'reopen')
  await act(reopened,'edit','writer',{title:'Fixed',labels:[]})
  const {item,events}=await call('items/1')
  assert.equal(item.title,'Fixed')
  assert.deepEqual(events.map(e=>e.action),['comment','close','reopen','edit'])
  assert.equal((await call('items?page=1')).total,1)
  assert.deepEqual(await call('summary'),{issues:1,pulls:0,stacks:0})
})
test('merge stack writes main once and resolves linked issues after success',async t=>{
  const {add,call,approve,act,updates,item}=setup(t)
  const issue=await add({})
  const parent=await add({head:'one',fixes:issue.number})
  const leaf=await add({head:'two',parent:parent.number,fixes:issue.number})
  assert.deepEqual(await call('summary'),{issues:1,pulls:2,stacks:1})
  assert.equal((await call('items/3/diff')).base,b)
  const ready=await approve(leaf)
  await act(ready,'merge-stack','owner',{},409)
  await approve(parent)
  await act(ready,'merge','owner',{},409)
  await act(ready,'merge-stack','writer',{},403)
  await act(ready,'merge-stack','owner',{sha:d},409)
  assert.equal(updates.length,0)
  await act(ready,'merge-stack','owner')
  assert.deepEqual(updates,[[a,c]])
  assert.equal((await item(1)).state,'closed')
  for(const n of [2,3])assert.equal((await item(n)).state,'merged')
  assert.equal((await call('items/1')).events.length,1)
  assert.deepEqual(await call('summary'),{issues:0,pulls:0,stacks:0})
})
test('approval tied to exact source, metadata, parent and target',async t=>{
  const {add,approve,act,tips,updates}=setup(t)
  const root=await approve(await add({head:'one'}))
  const child=await approve(await add({head:'three',parent:root.number}))
  tips.one=c
  await act(child,'merge-stack','owner',{},409)
  const reset=await act(root,'sync')
  assert.equal(reset.review,'pending')
  const updated=await approve(reset)
  await act(child,'merge-stack','owner',{},409)
  const synced=await act(child,'sync')
  assert.equal(synced.baseSha,c)
  assert.equal(synced.review,'pending')
  const edited=await act(updated,'edit','writer',{title:'changed'})
  assert.equal(edited.review,'pending')
  tips.main=b
  await act(edited,'approve','reviewer',{},409)
  assert.deepEqual(updates,[])
})
test('merge parent separately then child, drafts and review restrictions',async t=>{
  const {act,add,approve,updates}=setup(t)
  const draft=await add({head:'one',draft:true},'owner')
  await act(draft,'approve','reviewer',{},409)
  const ready=await act(draft,'ready','owner')
  await act(ready,'approve','owner',{},403)
  const changes=await act(ready,'changes','reviewer',{body:'Update docs.'})
  await act(changes,'merge','owner',{},409)
  const parent=await approve(changes)
  const child=await approve(await add({head:'two',parent:parent.number}))
  await act(parent,'merge','owner')
  await act(child,'merge','owner')
  assert.deepEqual(updates,[[a,b],[b,c]])
})
test('failed ref update leaves issues open, failed stack open and no stale lock',async t=>{
  const {add,approve,act,git,database,item}=setup(t)
  const issue=await add({})
  const root=await approve(await add({head:'one',fixes:issue.number}))
  git.advance=async()=>{throw Object.assign(new Error('ref changed'),{status:409})}
  await act(root,'merge','owner',{},409)
  assert.equal((await item(root.number)).state,'open')
  assert.equal((await item(1)).state,'open')
  assert.equal(database.prepare('SELECT COUNT(*) n FROM merge_locks').get().n,0)
})
test('permissions and branch boundaries fail closed',async t=>{
  const {call,add,act}=setup(t)
  await call('items',{kind:'issue',title:'Example'},null,401)
  await call('items',{kind:'issue',title:'Example'},'reader',403)
  await call('items',null,'reader',404,'unknown')
  await call('branches',{name:'review/issue',from:'main'},'writer',403)
  for(const name of ['main','review/../main','refs/heads/main']) await call('branches',{name,from:'main'},'owner',400)
  await call('branches',{name:'review/issue',from:'main'},'owner',201)
  await call('items',{kind:'pull',title:'Example',head:'main'},'writer',400)
  const row=await add({head:'one'})
  await call('items',{kind:'pull',title:'duplicate',head:'one'},'writer',409)
  await act(row,'approve','reviewer',{sha:e},409)
  await call('items',{kind:'pull',title:'cycle',parent:row.number,head:'one'},'writer',409)
})
