// Explicit operator-only initial publication. No HTTP service or automation is given write access.
// Requires exclusive R2 operator access: Wrangler's CLI does not expose a conditional atomic put.
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseCatalog} from '../src.mjs'

const here=path.dirname(fileURLToPath(import.meta.url))
const service=path.join(here,'..')
const stage=path.resolve(process.argv[2]??path.join(service,'staged'))
const mode=process.argv[3]??'--check-only'
const bucket='goported-git-registry'
const manifestKey='catalog/v1.json'
const wrangler=process.env.WRANGLER_BIN??path.resolve(service,'../../node_modules/.bin/wrangler')
if(!['--check-only','--publish'].includes(mode))throw Error('Expected --check-only or --publish')
if(mode==='--publish'&&process.env.GOPORTED_CONFIRM_INITIAL_PUBLISH!==bucket)throw Error('Explicit initial publication confirmation is required')
const plan=JSON.parse(await fs.readFile(path.join(stage,'upload-plan.json'),'utf8'))
const base=path.resolve(stage,'objects')
const baseReal=await fs.realpath(base)
const stagedCatalog=JSON.parse(await fs.readFile(path.join(base,manifestKey),'utf8'))
const catalog=parseCatalog(stagedCatalog)
const expected=new Set([manifestKey])
for(const [name,r] of catalog.repositories){
  for(const file of r.allowlist)expected.add(`git/${name}/${r.snapshot}/${file}`)
}
for(const [module,versions] of catalog.modules){
  for(const version of versions)for(const ext of ['info','mod','zip'])expected.add(`modules/${module}/${version.text}/release.${ext}`)
}
if(catalog.repositories.size!==1||!catalog.repositories.has('registry-demo')||
   !Array.isArray(plan.objects)||plan.objects.length!==expected.size||
   plan.objects.at(-1)?.key!==manifestKey)throw Error('Not a valid initial demo publication plan')
const seen=new Set()
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
async function verifyStage(entry){
  if(!entry||!expected.has(entry.key))throw Error('Unexpected key in publication plan')
  const file=path.join(base,entry.key)
  const info=await fs.lstat(file)
  if(!info.isFile()||await fs.realpath(file)!==path.join(baseReal,entry.key)||info.size!==entry.size)throw Error('Invalid staged object')
  if(digest(await fs.readFile(file))!==entry.sha256)throw Error('Staged object checksum mismatch')
  return file
}
for(const entry of plan.objects){
  if(seen.has(entry.key))throw Error('Duplicate key in publication plan')
  seen.add(entry.key);await verifyStage(entry)
}
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'goported-initial-publish-'))
let serial=0
function cli(args){
  return spawnSync(wrangler,[...args,"--config",path.join(service,"wrangler.toml")],{cwd:service,encoding:'utf8',env:{...process.env,WRANGLER_HIDE_BANNER:'true'},maxBuffer:2<<20})
}
async function existing(key){
  const file=path.join(temp,`${serial++}`)
  const result=cli(['r2','object','get',`${bucket}/${key}`,'--file',file,'--remote'])
  if(result.status===0)return await fs.readFile(file)
  // Only Wrangler's verified explicit missing-key response is accepted.
  if(result.status===1&&/The specified key does not exist\./.test(result.stdout+'\n'+result.stderr))return null
  throw Error(`Failed to verify remote object ${key}; nothing may be overwritten`)
}
async function assertMissing(entry){
  if(await existing(entry.key)!==null)throw Error(`Object already exists: ${entry.key}; refusing initial publication`)
}
try{
  // Verify current catalog first; never replace an existing catalog with this demo manifest.
  const current=await existing(manifestKey)
  if(current!==null){
    try{parseCatalog(JSON.parse(current.toString('utf8')))}catch{throw Error('Existing catalog invalid; refusing replacement')}
    throw Error('Catalog already initialized; use separately reviewed merged publication')
  }
  for(const entry of plan.objects)if(entry.key!==manifestKey)await assertMissing(entry)
  console.log('Verified empty catalog and all planned immutable object keys; staged hashes match.')
  if(mode==='--publish'){
    for(const entry of plan.objects){
      const file=await verifyStage(entry)
      await assertMissing(entry) // recheck immediately before each individual put
      const result=cli(['r2','object','put',`${bucket}/${entry.key}`,'--file',file,'--remote'])
      if(result.status!==0)throw Error(`Upload failed for ${entry.key}; catalog publication stopped`)
      const uploaded=await existing(entry.key)
      if(uploaded===null||uploaded.length!==entry.size||digest(uploaded)!==entry.sha256)throw Error(`Read-back verification failed for ${entry.key}`)
      console.log('Verified uploaded:',entry.key)
    }
    console.log('Initial catalog published last and verified.')
  }
}finally{await fs.rm(temp,{recursive:true,force:true})}
