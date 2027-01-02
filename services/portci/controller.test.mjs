// Exercise the deployed controllers, SQL schema, publisher and Git edge reader
// together. Fake only the external bindings, owner service and Go container.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {handle, tick} from './controller.mjs'
import edge from '../git-edge/src.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const yaml = read('../../.goported/ci.yml')
const ref = {module:'goported.com/ajv', version:'v1.23.45', commit:'a'.repeat(40)}
const source = {...ref, sum:'h1:uKnUsVCHRSMjadJukPP+hhxY8wDzZIgKeGK9EXwqa1s=',
  goModSum:'h1:bBtgl4LTH8pLN7CVcsWyj4UPF4OQWmeQ6E2TB+FrAcY='}
// One valid ZIP entry, goported.com/ajv@v1.23.45/go.mod.
const files = {
  info:btoa(JSON.stringify({Version:ref.version, Time:'2027-01-01T00:00:00Z'})),
  mod:btoa('module goported.com/ajv\n\ngo 1.25.2\n'),
  zip:'UEsDBBQAAAAAAAAAIQAOX5mhIwAAACMAAAAgAAAAZ29wb3J0ZWQuY29tL2FqdkB2MS4yMy40NS9nby5tb2Rtb2R1bGUgZ29wb3J0ZWQuY29tL2FqdgoKZ28gMS4yNS4yClBLAQIUAxQAAAAAAAAAIQAOX5mhIwAAACMAAAAgAAAAAAAAAAAAAACAAQAAAABnb3BvcnRlZC5jb20vYWp2QHYxLjIzLjQ1L2dvLm1vZFBLBQYAAAAAAQABAE4AAABhAAAAAAA='
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const limiter = {limit: async () => ({success:true})}
const headers = {'cf-connecting-ip':'192.0.2.3'}
const index = 'release-index/v1/catalog.json'
const base = 'https://repository.goported.com/' + ref.module + '/@v/'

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

function fixture(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(read('./schema.sql'))
  const data = {sha:ref.commit, jobs:[], downloads:[], bucket:new Bucket()}
  const registry = url => edge.fetch(new Request(url, {headers}), {ARTIFACTS:data.bucket, RATE_LIMITER:limiter})
  const env = {
    DB:d1(sql), ARTIFACTS:data.bucket, OWNER:'maintainer', LIMIT:limiter,
    HOSTED_GIT:{get(name) {
      return {
        async listRefs({prefix = ''} = {}) {
          const head = {target:'refs/heads/main', hash:ref.commit}
          const refs = [{name:head.target, kind:'branch', hash:head.hash}]
          if (name === 'ajv') refs.push({name:'refs/tags/' + ref.version, kind:'tag',
            shortName:ref.version, hash:'b'.repeat(40), peeledHash:data.sha})
          return {head, refs:refs.filter(r => r.name.startsWith(prefix))}
        },
        async readTree() {return {entries:(name==='axios'?['go.mod']:['go.mod','LICENSE']).map(name=>({name,mode:'100644'}))}},
        async readFile({path}) {
          assert.equal(path, '.goported/ci.yml')
          return {size:yaml.length, arrayBuffer:async () => new TextEncoder().encode(yaml).buffer}
        }
      }
    }},
    RUNNER:{newUniqueId:crypto.randomUUID.bind(crypto), get:() => ({
      async fetch(url, opts) {
        const req = new Request(url, opts)
        const job = await req.json()
        data.jobs.push(job)
        if (data.unavailable>0) {data.unavailable--;return new Response(null,{status:503})}
        if (data.fail) return Response.json({ok:false, error:'go.test failed',trace:data.trace}, {status:422})
        return Response.json({ok:true, dryRun:job.dryRun ?? false, source, files, trace:data.trace})
      }
    })}
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const req = new Request(url, opts)
    if (req.url === 'https://api.goported.com/v1/auth/me') {
      const auth = req.headers.get('authorization')
      if (auth === 'Bearer owner') return Response.json({id:env.OWNER, scopes:['submissions:publish']})
      if (auth === 'Bearer other') return Response.json({id:'other', scopes:['submissions:publish']})
      if (auth === 'Bearer read') return Response.json({id:env.OWNER, scopes:['submissions:read']})
      return new Response(null, {status:401})
    }
    assert.equal(req.headers.has('authorization'), false)
    assert.ok(req.url.startsWith(base))
    data.downloads.push(req.url)
    if (data.outage) return new Response(null, {status:503})
    return registry(req.url)
  })
  const run = () => sql.prepare('SELECT * FROM runs WHERE repo = ?').get('ajv')
  const act = (verb, patch = {}, token = 'owner') => {
    const {id, sha, digest} = run()
    return handle(new Request('https://git.goported.com/ci/runs/' + id + '/' + verb, {
      method:'POST', headers:{...headers, 'content-type':'application/json',
        ...(token ? {authorization:'Bearer ' + token} : {})},
      body: JSON.stringify({commit:sha, digest, ...patch})
    }), env)
  }
  return Object.assign(data, {
    sql, env, run, approve:act.bind(null, 'approve'), retry:act.bind(null, 'retry'),
    tick:(when=0) => tick(env, when),
    status:path => handle(new Request('https://git.goported.com/ci/' + path, {headers}), env),
    approval:() => sql.prepare('SELECT * FROM approvals').get(),
    get:path => registry(base + path),
    queueDry:() => sql.prepare('INSERT INTO runs(id,repo,module,version,sha,dry,created,updated) VALUES(?,?,?,?,?,1,0,0)')
      .run(crypto.randomUUID(), 'ajv', ref.module, ref.version, ref.commit)
  })
}

test('tag through approval to first-party indexed download, with no GitHub dependency', async t => {
  const f = fixture(t)
  await f.tick()
  const row = f.run()
  assert.equal(row?.state, 'pending', row?.error)
  assert.match(row.digest, /^[0-9a-f]{64}$/)
  assert.equal(row.sha, ref.commit)
  assert.equal(f.jobs[0].config, yaml)
  assert.equal(f.jobs[0].commit, ref.commit)
  await f.tick()
  assert.equal(f.jobs.length, 1)
  assert.equal((await f.get(ref.version + '.zip')).status, 404)
  assert.ok(!(await (await f.get('list')).text()).includes(ref.version))
  for (const token of ['', 'other', 'read']) assert.equal((await f.approve({}, token)).ok, false)
  for (const patch of [{commit:'d'.repeat(40)}, {digest:'e'.repeat(64)}])
    assert.equal((await f.approve(patch)).ok, false)
  assert.equal(f.approval(), undefined)
  assert.equal(f.run().state, 'pending')
  assert.ok(!f.bucket.has(index))
  assert.ok((await f.approve()).ok)
  assert.equal(f.approval().digest, row.digest)
  assert.equal(f.approval().sha, row.sha)
  assert.equal(f.approval().principal, 'maintainer')
  await f.tick()
  assert.equal(f.run().state, 'published', f.run().error)
  assert.ok(f.bucket.has(index))
  assert.ok((await (await f.get('list')).text()).split('\n').includes(ref.version))
  for (const [ext, value] of Object.entries(files)) {
    const path = ref.version + '.' + ext
    assert.ok(f.downloads.includes(base + path))
    const response = await f.get(path)
    assert.equal(response.headers.get('x-goported-source'), 'published-r2')
    assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'), value)
  }
  await f.tick()
  assert.equal(f.jobs.length, 1)
  assert.equal(f.run().state, 'published')
})

test('tag move after approval blocks publication of the previously staged bytes', async t => {
  const f = fixture(t)
  await f.tick()
  assert.ok((await f.approve()).ok)
  f.sha = 'c'.repeat(40)
  await f.tick()
  assert.equal(f.run().state, 'publish_failed')
  assert.ok(!f.bucket.has(index))
  assert.equal(f.downloads.length, 0)
})

test('unsuccessful validation cannot be promoted', async t => {
  const f = fixture(t)
  f.fail = true
  await f.tick()
  assert.equal(f.run().state, 'failed')
  assert.equal(f.jobs.length, 1)
  assert.equal((await f.approve()).ok, false)
  assert.equal(f.approval(), undefined)
  assert.ok(!f.bucket.has(index))
})

test('a successful dry run never authorizes an approval or writes the index', async t => {
  const f = fixture(t)
  f.queueDry()
  await f.tick(60000)
  assert.equal(f.run().state, 'verified', f.run().error)
  assert.equal((await f.approve()).ok, false)
  assert.equal(f.approval(), undefined)
  assert.ok(!f.bucket.has(index))
})

test('a staged object changed after approval cannot enter the release index', async t => {
  const f = fixture(t)
  await f.tick()
  assert.ok((await f.approve()).ok)
  const key = [...f.bucket.keys()].find(k => k.startsWith('portci/staged/'))
  const input = await (await f.bucket.get(key)).json()
  input.files.info = btoa(atob(input.files.info).replace('2027', '2026'))
  await f.bucket.put(key, JSON.stringify(input))
  await f.tick()
  assert.equal(f.run().state, 'publish_failed')
  assert.ok(!f.bucket.has(index))
  assert.equal(f.downloads.length, 0)
})

test('overlapping scans claim one job and cover all 156 configured repositories', async t => {
  const f = fixture(t)
  await Promise.all([f.tick(), f.tick()])
  for (let i = 1; i < 5; i++) await f.tick(i * 60000)
  const {coverage, runs} = await (await f.status('runs')).json()
  assert.equal(coverage.total, 156)
  assert.equal(coverage.scanned, coverage.total)
  assert.equal(coverage.configured, coverage.total)
  const {repos}=await (await f.status('repos')).json()
  assert.deepEqual(repos.filter(row=>row.problem).map(row=>row.repo),['axios'])
  assert.equal(runs.length, 1)
  assert.equal(runs[0].state, 'pending')
  assert.equal(f.jobs.length, 1)
  assert.ok((await f.approve()).ok)
  assert.equal((await f.approve()).status, 409)
  await Promise.all([f.tick(), f.tick()])
  assert.equal(f.downloads.length, 3)
  assert.equal(f.run().state, 'published')
})

test('registry read-back failure retries the identical approved release', async t => {
  const f = fixture(t)
  await f.tick()
  assert.ok((await f.approve()).ok)
  f.outage = true
  await f.tick()
  assert.equal(f.run().state, 'publish_failed')
  assert.ok(f.bucket.has(index))
  const receipt = 'release-content/v1/receipts/' + ref.module + '/' + ref.version + '.json'
  const immutable = (await f.bucket.get(receipt)).etag
  assert.equal((await f.retry({digest:'0'.repeat(64)})).ok, false)
  assert.equal((await f.retry({}, 'other')).ok, false)
  f.outage = false
  assert.ok((await f.retry()).ok)
  await f.tick()
  assert.equal(f.run().state, 'published')
  assert.equal((await f.bucket.get(receipt)).etag, immutable)
  assert.equal(f.jobs.length, 1)
  assert.ok(![...f.bucket.keys()].some(k => k.startsWith('portci/staged/')))
})

test('transient container outage retries identical job and cannot grant approval', async t => {
  const f=fixture(t)
  f.unavailable=1
  await f.tick()
  assert.equal(f.jobs.length,2)
  assert.deepEqual(f.jobs[0],f.jobs[1])
  assert.equal(f.run().state,'pending')
  assert.equal(f.approval(),undefined)
  assert.ok(!f.bucket.has(index))
})

test('only the two read-only dashboard assets are authorized by the page policy', async t => {
  const f = fixture(t)
  const dashboard = await f.status('')
  const policy = dashboard.headers.get('content-security-policy')
  const base = 'https://git.goported.com/ci/'
  assert.ok(policy.includes("default-src 'none'"))
  assert.ok(policy.includes('script-src ' + base + 'view.js ' + base + 'dashboard.js;'))
  const source = read('../shared/portci-view.mjs')
  for (const path of ['view.js', 'dashboard.js']) {
    // Static requests need neither a database nor a runner.
    const request = method => handle(new Request(base + path, {method}), {}, source)
    const asset = await request('GET')
    assert.equal(asset.status, 200)
    assert.match(asset.headers.get('content-type'), /^text\/javascript/)
    assert.equal(asset.headers.get('x-content-type-options'), 'nosniff')
    if (path === 'view.js') assert.equal(await asset.text(), source)
    else assert.match(await asset.text(), /from '\/ci\/view.js'/)
    assert.equal((await request('HEAD')).body, null)
    assert.equal((await request('POST')).status, 405)
  }
  assert.equal((await f.status('unknown.js')).status, 404)
})

const step = {
  label:'go.test', command:'go test -count=1 ./...', log:'TestParse failed at main_test.go:44',
  durationMs:1250, exitCode:1, status:'failed', error:'go.test failed (exit 1)'
}

test('command diagnostics belong to a single attempt and stay out of HTML and summary feeds', async t => {
  const f=fixture(t)
  f.fail=true
  f.trace=[{...step, owner:'hidden', env:'hidden', files:'hidden'}]
  await f.tick()
  const row=f.run(), path='runs/'+row.id+'/trace'
  const feed=await (await f.status('runs')).json()
  assert.equal(feed.runs[0].traced,1)
  assert.ok(!JSON.stringify(feed).includes('TestParse'))
  assert.ok(!(await (await f.status('')).text()).includes('TestParse'))
  const response=await f.status(path)
  assert.equal(response.headers.get('access-control-allow-origin'),'https://goported.com')
  const {model}=await response.json()
  assert.equal(model.traceId,undefined)
  assert.ok(!JSON.stringify(model).includes('hidden'))
  const node=model.nodes.find(n=>n.id==='validate')
  assert.equal(node.durationMs,1250)
  assert.deepEqual(node.trace,[step])
  assert.equal(node.error,step.error)
  assert.equal(model.nodes.find(n=>n.id==='receipt').status,'skipped')
  assert.equal((await f.status('runs/'+crypto.randomUUID()+'/trace')).status,404)
  assert.equal((await handle(new Request('https://git.goported.com/ci/'+path,{method:'POST'}),f.env)).status,405)
  assert.equal((await f.retry()).status,202)
  assert.ok(!(await (await f.status(path)).text()).includes('TestParse'))
  f.fail=false
  f.trace=[{label:'go.verify',command:'go mod verify',log:'all modules verified',durationMs:5,exitCode:0,status:'done'}]
  await f.tick()
  await f.approve()
  await f.tick()
  const published=(await (await f.status(path)).json()).model
  assert.equal(published.nodes.find(n=>n.id==='validate').trace[0].log,'all modules verified')
  assert.equal(published.nodes.find(n=>n.id==='publish').trace.length,5)
  assert.ok(!JSON.stringify(published).includes('TestParse'))
  assert.equal(f.sql.prepare('SELECT count(*) n FROM run_traces').get().n,2)
})

test('staging failures are attributed to the receipt, including a partial log', async t => {
  const f=fixture(t)
  f.fail=true
  f.trace=[{...step,label:'go.stage (source and public Go checksum)',error:'go.stage timeout',
    command:'portci-stage', log:'checking checksums', exitCode:null, truncated:true}]
  await f.tick()
  const {model}=await (await f.status('runs/'+f.run().id+'/trace')).json()
  const node=id=>model.nodes.find(n=>n.id===id)
  assert.equal(node('validate').status,'done')
  assert.equal(node('receipt').status,'failed')
  assert.equal(node('receipt').error,'go.stage timeout')
  assert.equal(node('receipt').trace[0].exitCode,null)
  assert.equal(node('receipt').trace[0].truncated,true)
  assert.equal(node('publish').status,'skipped')
})
