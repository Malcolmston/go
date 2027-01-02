// End-to-end replay of a pinned, publicly released GoPorted module.
// Run explicitly with Node 24, Go 1.25.2, Git and Python 3 on a trusted test host.
// No cloud credentials or remote writes. Fixture auth, D1, R2 and Git metadata
// are local. Source checkout, Go tools, publisher and registry code are real.
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {readdirSync,chmodSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
const run = promisify(execFile)
const ref = {module:'goported.com/uuid',version:'v0.2.0',commit:'3bf104b604e54ca75c1eef10ddafbbd0b7eb9bff'}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const limiter = {limit:async () => ({success:true})}
const headers = {'cf-connecting-ip':'192.0.2.3'}
const base = 'https://repository.goported.com/'
const root = mkdtempSync(join(tmpdir(),'portci-replay-'))
const path = p => join(root,p)
const read = p => readFileSync(path(p),'utf8')
const json = p => JSON.parse(read(p))
const environment = {
  HOME:path('home'), TMPDIR:path('temp'), PATH:process.env.PATH, LANG:'en_US.UTF-8',
  GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null', GIT_TERMINAL_PROMPT:'0',
  GOENV:'off', GOWORK:'off', GOTOOLCHAIN:'local', GOTELEMETRY:'off',
  GOPROXY:'https://proxy.golang.org', GOSUMDB:'sum.golang.org', GONOSUMDB:'none', GONOPROXY:'none',
  GOMODCACHE:path('home/modules'), GOPATH:path('home/go'), GOCACHE:path('home/cache')
}
async function command(cwd,bin,args,extra={}) {
  const {stdout} = await run(bin,args,{cwd:path(cwd),env:{...environment,...extra},timeout:120000})
  return stdout
}

function d1(sql) {
  function prepare(query, values = []) {
    const statement = sql.prepare(query)
    return {
      bind: (...args) => prepare(query, args),
      async first(column) {
        const row = statement.get(...values)
        return (column ? row?.[column] : row) ?? null
      },
      async run() {
        const before = sql.prepare('SELECT total_changes() AS n').get().n
        const results = statement.all(...values)
        const changes = sql.prepare('SELECT total_changes() AS n').get().n - before
        return {success:true, results, meta:{changes}}
      },
      async all() { return this.run() }
    }
  }
  return {prepare, async batch(statements) {
    sql.exec('BEGIN')
    try {
      const results = []
      for (const s of statements) results.push(await s.all())
      sql.exec('COMMIT')
      return results
    } catch (e) { sql.exec('ROLLBACK'); throw e }
  }}
}

class Bucket extends Map {
  async get(key) {
    const data = super.get(key)
    if (!data) return null
    return {size:data.byteLength, etag:hash(data), arrayBuffer:async () => Uint8Array.from(data).buffer,
      json:async () => JSON.parse(data), text:async () => data.toString()}
  }
  async put(key, bytes, {onlyIf, sha256} = {}) {
    const prev = super.get(key)
    if (onlyIf?.etagDoesNotMatch === '*' && prev) return null
    if (onlyIf?.etagMatches && (!prev || onlyIf.etagMatches !== hash(prev))) return null
    if (sha256) assert.equal(sha256, hash(bytes))
    this.set(key, Buffer.from(bytes))
    return {etag:hash(bytes)}
  }
}


function copyFixture() {
  for (const dir of ['home','temp','consumer']) mkdirSync(path(dir))
  for (const file of [
    '.goported/ci.yml','app/api/module-discovery/modules.json',
    'services/shared/portal-theme.mjs','services/shared/portal-tokens.mjs','services/shared/portci-model.mjs',
    'services/portci/schema.sql','services/portci/controller.mjs','services/portci/dashboard.mjs',
    'services/portci/publish.mjs','services/portci/trace.mjs','services/portci/legacy-tags.json',
    'services/git-edge/hosted-repos.json','services/git-edge/legacy-versions.json',
    'services/git-edge/src.mjs','services/git-edge/browser.mjs','services/git-edge/browser-style.mjs',
    'services/git-edge/repository-browser.mjs','services/git-edge/repository-catalog.json',
    'services/git-edge/markdown.mjs','services/git-edge/source-preview.mjs','services/release-publisher/source.py',
    'services/release-publisher/stage/go.mod','services/release-publisher/stage/go.sum',
    'services/release-publisher/stage/main.go'
  ]) {
    mkdirSync(dirname(path(file)),{recursive:true})
    copyFileSync(fileURLToPath(new URL('../../'+file,import.meta.url)),path(file))
  }
  // In this private copy only, replay one historical release as an unseen tag.
  for (const [file,name] of [['services/portci/legacy-tags.json','uuid'],
    ['services/git-edge/legacy-versions.json',ref.module]]) {
    const data=json(file)
    assert.ok(data[name].includes(ref.version))
    data[name]=data[name].filter(v=>v!==ref.version)
    writeFileSync(path(file), JSON.stringify(data))
  }
}

async function validate(job) {
  assert.deepEqual(job,{...ref,config:read('.goported/ci.yml'),dryRun:false})
  const args=[ref.module,ref.version,ref.commit]
  console.log(await command('.', 'python3',['services/release-publisher/source.py',...args,path('source')]))
  console.log(await command('source','go',['mod','verify']))
  await command('source','go',['build','-o','/dev/null','./...'])
  console.log('Build succeeded')
  console.log(await command('source','go',['test','-count=1','./...']))
  console.log(await command('services/release-publisher/stage','go',
    ['run','-mod=readonly','.',path('source'),...args,path('staged')]))
  const files = Object.fromEntries(['info','mod','zip'].map(ext =>
    [ext,readFileSync(path('staged/release.'+ext)).toString('base64')]))
  return Response.json({ok:true,dryRun:false,source:json('staged/source.json'),files})
}
const sql = new DatabaseSync(':memory:')
const realFetch = globalThis.fetch
let server
try {
  copyFixture()
  const {handle,tick} = await import(pathToFileURL(path('services/portci/controller.mjs')))
  const {default:edge} = await import(pathToFileURL(path('services/git-edge/src.mjs')))
  sql.exec(read('services/portci/schema.sql'))
  const yaml = new TextEncoder().encode(read('.goported/ci.yml'))
  const bucket = new Bucket()
  const env = {
    OWNER:'fixture-owner',LIMIT:limiter,ARTIFACTS:bucket,RATE_LIMITER:limiter,DB:d1(sql),
    HOSTED_GIT:{get(name) {
      return {async listRefs({prefix=''}) {
        const refs=[{name:'refs/heads/main', hash:ref.commit}]
        if (name==='uuid') refs.push({name:'refs/tags/'+ref.version, hash:ref.commit})
        return {refs:refs.filter(item=>item.name.startsWith(prefix))}
      },async readTree() {return {entries:['go.mod','LICENSE'].map(name=>({name,mode:'100644'}))}},
        async readFile({path}) {
        assert.equal(path,'.goported/ci.yml')
        return {size:yaml.length,arrayBuffer:async()=>yaml.buffer}
      }}
    }},
    RUNNER:{newUniqueId:()=>crypto.randomUUID(),get:()=>({fetch:async (url,options) =>
      validate(await new Request(url,options).json())})}
  }
  const registry = url => edge.fetch(new Request(url,{headers}),env)
  const audit = []
  globalThis.fetch = async (url,options) => {
    const req=new Request(url,options)
    if (req.url==='https://api.goported.com/v1/auth/me') {
      assert.equal(req.headers.get('authorization'),'Bearer fixture-only')
      return Response.json({id:env.OWNER,scopes:['submissions:publish']})
    }
    assert.ok(req.url.startsWith(base+ref.module+'/@v/'))
    assert.ok(!req.headers.has('authorization'))
    audit.push(req.url)
    return registry(req.url)
  }
  const nameIndex=json('services/git-edge/hosted-repos.json').indexOf('uuid')
  assert.ok(nameIndex>=0)
  const step=()=>tick(env,60000*(nameIndex%5))
  const getRun=()=>sql.prepare('SELECT * FROM runs WHERE repo = ?').get('uuid')
  await step()
  const row=getRun()
  assert.equal(row?.state,'pending',row?.error)
  assert.equal(row.sha,ref.commit)
  const moduleURL=base+ref.module+'/@v/'+ref.version
  assert.equal((await registry(moduleURL+'.zip')).status,404)
  const approve=(auth,digest=row.digest)=>handle(new Request('https://git.goported.com/ci/runs/'+row.id+'/approve',{
    method:'POST',headers:{...headers,'content-type':'application/json',...(auth?{authorization:'Bearer fixture-only'}:{})},
    body:JSON.stringify({commit:row.sha,digest})
  }),env)
  assert.equal((await approve(false)).status,401)
  assert.equal((await approve(true,'0'.repeat(64))).status,409)
  assert.ok(!bucket.has('release-index/v1/catalog.json'))
  console.log('Before approval: ZIP 404, unauthenticated 401, mismatched approval 409')
  assert.equal((await approve(true)).status,202)
  assert.equal(getRun().state,'approved')
  await step()
  assert.equal(getRun().state,'published',getRun().error)
  assert.equal(audit.length,3)
  assert.ok((await (await registry(base+ref.module+'/@v/list')).text()).split('\n').includes(ref.version))
  console.log('Approved in fixture, automatic publish and registry read-back succeeded',audit)
  const served=new Set()
  server=createServer(async (req,res)=>{
    try {
      if (!req.url.startsWith('/'+ref.module+'/@v/')) return res.writeHead(404).end()
      const r=await registry(base+req.url.slice(1))
      assert.equal(r.headers.get('x-goported-source'),'published-r2')
      const body=Buffer.from(await r.arrayBuffer())
      served.add(req.url)
      res.writeHead(r.status,{'content-type':r.headers.get('content-type'),'content-length':body.length}).end(body)
    } catch {res.writeHead(502).end()}
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const result=JSON.parse(await command('consumer','go',['mod','download','-json',ref.module+'@'+ref.version],
    {GOPROXY:'http://127.0.0.1:'+server.address().port,GOPATH:path('consumer/go'),GOMODCACHE:path('consumer/modules')}))
  const manifest=json('staged/source.json')
  assert.equal(result.Path,ref.module)
  assert.equal(result.Version,ref.version)
  assert.equal(result.Sum,manifest.sum)
  assert.equal(result.GoModSum,manifest.goModSum)
  for (const [ext,file] of [['info',result.Info],['mod',result.GoMod],['zip',result.Zip]]) {
    assert.ok(served.has('/'+ref.module+'/@v/'+ref.version+'.'+ext))
    assert.deepEqual(readFileSync(file),readFileSync(path('staged/release.'+ext)))
  }
  console.log('Fresh loopback-only Go download passed, GOSUMDB=sum.golang.org',result.Sum,result.GoModSum)
  console.log('Verified identical bytes for',...served)
} finally {
  globalThis.fetch=realFetch
  server?.close()
  sql.close()
  // Go marks downloaded module directories read-only. Restore write
  // access only to directories inside this fixture, without following links.
  function writable(dir) {
    chmodSync(dir,0o700)
    for (const file of readdirSync(dir,{withFileTypes:true}))
      if (file.isDirectory()) writable(join(dir,file.name))
  }
  writable(root)
  rmSync(root,{recursive:true,force:true,maxRetries:3})
}
