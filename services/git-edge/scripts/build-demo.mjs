// Operator-local deterministic publication staging for the original harmless demo.
// This script has no network access and never uploads or changes a live catalog.
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import {createHash} from 'node:crypto'

const here=path.dirname(fileURLToPath(import.meta.url))
const stage=path.resolve(process.argv[2]??path.join(here,'../staged'))
const NAME='registry-demo', MODULE='goported.com/registry-demo', VERSION='v0.1.0', TIME='2027-01-01T00:00:00Z'
const input=path.join(here,'../demo')
const files=['LICENSE','README.md','demo.go','demo_test.go','go.mod']
const sha=b=>createHash('sha256').update(b).digest('hex')
const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_AUTHOR_NAME:'GoPorted',GIT_AUTHOR_EMAIL:'registry@goported.com',GIT_COMMITTER_NAME:'GoPorted',GIT_COMMITTER_EMAIL:'registry@goported.com',GIT_AUTHOR_DATE:TIME,GIT_COMMITTER_DATE:TIME}
function run(cwd,command,args,extra={}) {
  const r=spawnSync(command,args,{cwd,encoding:'utf8',env,...extra})
  if(r.status!==0)throw Error(`${command} failed: ${r.stderr??r.error}`)
  return r.stdout.trim()
}
async function write(key,bytes){
  const file=path.join(stage,'objects',...key.split('/'))
  await fs.mkdir(path.dirname(file),{recursive:true})
  await fs.writeFile(file,bytes,{flag:'wx'})
}
async function walk(dir,relative=''){
  let result=[]
  for(const ent of await fs.readdir(path.join(dir,relative),{withFileTypes:true})){
    const p=relative?`${relative}/${ent.name}`:ent.name
    if(ent.isDirectory())result.push(...await walk(dir,p))
    else if(ent.isFile())result.push(p)
  }
  return result
}
await fs.mkdir(stage) // fail if already exists: never silently replace staged publication
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'goported-demo-'))
try {
  const working=path.join(temp,'working'), bare=path.join(temp,'snapshot.git')
  await fs.mkdir(working)
  for(const f of files) await fs.copyFile(path.join(input,f),path.join(working,f))
  run(working,'git',['init','--initial-branch=main','--object-format=sha1'])
  run(working,'git',['add','--',...files])
  run(working,'git',['-c','commit.gpgSign=false','commit','-m','GoPorted registry demo v0.1.0'])
  run(working,'git',['tag',VERSION])
  const commit=run(working,'git',['rev-parse','HEAD'])
  run(temp,'git',['clone','--bare','--no-hardlinks',working,bare])
  run(bare,'git',['repack','-ad'])
  run(bare,'git',['update-server-info','-f'])
  run(bare,'git',['fsck','--full'])

  const allowed=/^(?:HEAD|info\/refs|objects\/info\/packs|objects\/[0-9a-f]{2}\/[0-9a-f]{38}|objects\/pack\/pack-[0-9a-f]{40}\.(?:idx|pack))$/
  const gitFiles=(await walk(bare)).filter(f=>allowed.test(f)).sort()
  if(!gitFiles.includes('HEAD')||!gitFiles.includes('info/refs')||!gitFiles.includes('objects/info/packs'))throw Error('Incomplete Git snapshot')
  const fileDigests=[]
  for(const file of gitFiles)fileDigests.push([file,sha(await fs.readFile(path.join(bare,file)))])
  const snapshot=sha(JSON.stringify(fileDigests))
  for(const file of gitFiles)await write(`git/${NAME}/${snapshot}/${file}`,await fs.readFile(path.join(bare,file)))

  const releaseBase=`modules/${MODULE}/${VERSION}`
  await write(`${releaseBase}/release.info`,JSON.stringify({Version:VERSION,Time:TIME})+'\n')
  await write(`${releaseBase}/release.mod`,await fs.readFile(path.join(working,'go.mod')))
  const zip=path.join(temp,'release.zip')
  // Archive exact committed source with the Go module ZIP prefix. No package code is executed.
  run(working,'python3',['-c',`
import sys,zipfile
from pathlib import Path
out,prefix,*files=sys.argv[1:]
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED) as z:
  for name in files:
    info=zipfile.ZipInfo(prefix+name,date_time=(2027,1,1,0,0,0))
    info.create_system=3
    info.external_attr=0o100644<<16
    info.compress_type=zipfile.ZIP_DEFLATED
    z.writestr(info,Path(name).read_bytes())
`,zip,`${MODULE}@${VERSION}/`,...files])
  await write(`${releaseBase}/release.zip`,await fs.readFile(zip))
  const catalog={schemaVersion:1,repositories:[{name:NAME,description:'A small Go module demonstrating first-party Git and module registry distribution.',snapshot,files:gitFiles,majorPaths:[],releases:{[MODULE]:[VERSION]}}]}
  await write('catalog/v1.json',JSON.stringify(catalog,null,2)+'\n')
  const keys=(await walk(path.join(stage,'objects'))).sort((a,b)=>a==='catalog/v1.json'?1:b==='catalog/v1.json'?-1:a.localeCompare(b))
  const plan=[]
  for(const key of keys){
    const bytes=await fs.readFile(path.join(stage,'objects',key))
    plan.push({key,size:bytes.length,sha256:sha(bytes)})
  }
  await fs.writeFile(path.join(stage,'upload-plan.json'),JSON.stringify({name:NAME,module:MODULE,version:VERSION,commit,snapshot,objects:plan},null,2)+'\n')
  console.log(JSON.stringify({stage,module:MODULE,version:VERSION,commit,snapshot,objects:plan.length},null,2))
} finally {
  await fs.rm(temp,{recursive:true,force:true})
}
