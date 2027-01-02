import {test} from 'node:test'
import assert from 'node:assert/strict'
import edge from '../src.mjs'
import metadata from '../catalog.mjs'
import standalone from '../standalone-catalog.json' with {type:'json'}
import hosted from '../hosted-repos.json' with {type:'json'}
import api from '../../api/src/hosted-repos.json' with {type:'json'}

test('standalone repositories are discoverable but require release receipts',async()=>{
  assert.deepEqual(api,hosted)
  assert.equal(new Set(hosted).size,hosted.length)
  assert.equal(Object.keys(standalone).length,50)
  const env={ARTIFACTS:{get:async()=>null},RATE_LIMITER:{limit:async()=>({success:true})}}
  for (const id of Object.keys(standalone)){
    assert.ok(hosted.includes(id))
    assert.ok(metadata[id].summary)
    const r=await edge.fetch(new Request('https://repository.goported.com/goported.com/'+id+'/@latest',
      {headers:{'cf-connecting-ip':'127.0.0.1'}}),env)
    assert.equal(r.status,404,id)
  }
})
