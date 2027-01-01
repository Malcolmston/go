import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)
const here=path.dirname(fileURLToPath(import.meta.url))
const stageScript=path.join(here,'../scripts/build-demo.mjs')
const publishScript=path.join(here,'../scripts/publish-initial.mjs')
test('initial publisher checks keys, verifies readback, refuses any overwrite, and publishes manifest last',async t=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'goported-publisher-test-'))
  t.after(()=>fs.rm(temp,{recursive:true,force:true}))
  const stage=path.join(temp,'stage'), bucket=path.join(temp,'mock-bucket'), fake=path.join(temp,'wrangler')
  await run(process.execPath,[stageScript,stage])
  await fs.mkdir(bucket)
  const fakeSource=`#!${process.execPath}
const fs=require('node:fs'),path=require('node:path')
const [,,r2,object,op,remote,flag,file]=process.argv
if(r2!=='r2'||object!=='object')process.exit(2)
const key=remote.slice('goported-git-registry/'.length), destination=path.join(process.env.FAKE_BUCKET,key)
if(op==='get'){
  if(!fs.existsSync(destination)){console.error('The specified key does not exist.');process.exit(1)}
  fs.copyFileSync(destination,file)
}else if(op==='put'){
  if(fs.existsSync(destination)){console.error('Overwrite attempted');process.exit(2)}
  fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(file,destination)
  fs.appendFileSync(path.join(process.env.FAKE_BUCKET,'upload-order.log'),key+'\\n')
}else process.exit(2)
`
  await fs.writeFile(fake,fakeSource,{mode:0o700})
  const env={...process.env,WRANGLER_BIN:fake,FAKE_BUCKET:bucket,GOPORTED_CONFIRM_INITIAL_PUBLISH:'goported-git-registry'}
  await run(process.execPath,[publishScript,stage,'--check-only'],{env})
  assert.deepEqual(await fs.readdir(bucket),[])
  const plan=JSON.parse(await fs.readFile(path.join(stage,'upload-plan.json'),'utf8'))
  const first=plan.objects[0].key
  const existing=path.join(bucket,first)
  await fs.mkdir(path.dirname(existing),{recursive:true});await fs.writeFile(existing,'existing')
  await assert.rejects(run(process.execPath,[publishScript,stage,'--publish'],{env}),/Object already exists/)
  assert.equal(await fs.readFile(existing,'utf8'),'existing')
  await fs.unlink(existing)
  await run(process.execPath,[publishScript,stage,'--publish'],{env})
  const order=(await fs.readFile(path.join(bucket,'upload-order.log'),'utf8')).trim().split('\n')
  assert.deepEqual(order,plan.objects.map(x=>x.key))
  await assert.rejects(run(process.execPath,[publishScript,stage,'--publish'],{env}),/Catalog already initialized/)
})
