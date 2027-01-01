import worker from './worker.mjs'
import names from '../git-edge/hosted-repos.json' with {type:'json'}
import {test} from 'node:test'
import assert from 'node:assert/strict'
test('all reviewed hosted modules, including subpackages',async()=>{
  for (const name of names) {
    const r=await worker.fetch(new Request('https://goported.com/'+name+'/sub?go-get=1'))
    assert.ok((await r.text()).includes('content="goported.com/'+name+' git https://git.goported.com/'+name+'.git"'))
  }
})
test('site requests and prefix collisions pass through',async t=>{
  t.mock.method(globalThis,'fetch',async req=>new Response(req.url))
  for (const path of ['/uuid','/uuid-demo?go-get=1','/uuid?go-get=0','/unlisted?go-get=1']) {
    const url='https://goported.com'+path
    assert.equal(await (await worker.fetch(new Request(url))).text(),url)
  }
})
