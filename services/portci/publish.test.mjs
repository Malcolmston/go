import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {publish, stageReceipt} from './publish.mjs'

const INDEX = 'release-index/v1/catalog.json'
const RECEIPT = 'release-content/v1/receipts/goported.com/example/v1.2.3.json'
const LEGACY = 'catalog/v1.json'
const hash = b => createHash('sha256').update(b).digest('hex')

function sample() {
  const ref = {module: 'goported.com/example', version: 'v1.2.3', commit: '1'.repeat(40)}
  const source = {...ref, sum: 'h1:DKdFuDtvUs2Vv3MDQ2UfFDTQ4bUYYwbyNFeyDmU+I3E=',
    goModSum: 'h1:/yuJbGKf23pGe2/pUy+ktLixnP4IEyfbUX6ceEJHa0g='}
  const files = {
    info: btoa(JSON.stringify({Version: ref.version, Time: '2027-01-01T00:00:00Z'})),
    mod: btoa('module goported.com/example\n'),
    zip: 'UEsDBBQAAAAAAAAAIQC9B30wHAAAABwAAAAiAAAAZ29wb3J0ZWQuY29tL2V4YW1wbGVAdjEuMi4zL2dvLm1vZG1vZHVsZSBnb3BvcnRlZC5jb20vZXhhbXBsZQpQSwECFAMUAAAAAAAAACEAvQd9MBwAAAAcAAAAIgAAAAAAAAAAAAAAgAEAAAAAZ29wb3J0ZWQuY29tL2V4YW1wbGVAdjEuMi4zL2dvLm1vZFBLBQYAAAAAAQABAFAAAABcAAAAAAA='
  }
  return {...ref, source, files}
}

class Bucket {
  map = new Map()
  calls = []
  seed(key, data) {this.map.set(key, Buffer.from(JSON.stringify(data)))}
  async get(key) {
    const body = this.map.get(key)
    if (!body) return null
    return {size: body.length, etag: hash(body), arrayBuffer: async () => Uint8Array.from(body).buffer}
  }
  async put(key, bytes, {onlyIf, sha256}) {
    assert.equal(sha256, hash(bytes))
    this.calls.push({key, onlyIf})
    if (key !== INDEX) assert.deepEqual(onlyIf, {etagDoesNotMatch: '*'})
    if (this.before && await this.before(key, bytes)) return null
    const prior = this.map.get(key)
    if (prior ? onlyIf.etagMatches !== hash(prior) : onlyIf.etagDoesNotMatch !== '*') return null
    this.map.set(key, Buffer.from(bytes))
    return {etag: sha256}
  }
}

test('new release matches the v1 Python wire format, is indexed last, and retries without writes', async () => {
  const bucket = new Bucket(), input = sample()
  const receipt = await publish(bucket, input)
  assert.deepEqual(receipt, await stageReceipt(input))
  const files = {}
  for (const [ext, value] of Object.entries(input.files)) {
    const bytes = Buffer.from(value, 'base64')
    files[ext] = {sha256: hash(bytes), size: bytes.length}
    assert.deepEqual(bucket.map.get('release-content/v1/blobs/' + hash(bytes)), bytes)
  }
  const {commit, module, version, source: {goModSum, sum}} = input
  assert.equal(bucket.map.get(RECEIPT).toString(),
    JSON.stringify({commit, files, goModSum, module, schemaVersion: 1, sum, version}) + '\n')
  assert.equal(bucket.map.get(INDEX).toString(),
    '{"modules":{"goported.com/example":["v1.2.3"]},"schemaVersion":1}\n')
  assert.deepEqual(bucket.calls.slice(3).map(c => c.key), [RECEIPT, INDEX])
  assert.deepEqual(await publish(bucket, input), receipt)
  assert.equal(bucket.calls.length, 5)
})

test('reject unbound provenance, invalid metadata, checksums and zip prefixes before writing', async () => {
  for (const mutate of [
    r => {r.source.commit = '0'.repeat(40)}, r => {r.source.version = 'v1.0.0'},
    r => {r.source.module = 'goported.com/other'}, r => {r.source.sum = 'bad'},
    r => {r.module = r.source.module = '../example'}, r => {r.source.extra = true},
    r => {r.version = r.source.version = 'v2.0.0'}, r => {r.version = r.source.version = 'v1.0.0-01'},
    r => {r.files.mod = btoa('module goported.com/other\n')}, r => {r.files.info = btoa('{}')},
    r => {r.files.zip = btoa(atob(r.files.zip).replace('example', 'another'))},
    r => {r.files.zip += '    '}, r => {delete r.files.info}, r => {r.files.extra = 'test'},
  ]) {
    const input = sample(), bucket = new Bucket()
    mutate(input)
    await assert.rejects(publish(bucket, input))
    assert.equal(bucket.calls.length, 0)
  }
})

test('reject rebinding a version to different commit or artifact', async () => {
  const bucket = new Bucket(), input = sample()
  await publish(bucket, input)
  const changed = sample()
  changed.commit = changed.source.commit = '2'.repeat(40)
  await assert.rejects(publish(bucket, changed), /Immutable/)
  input.files.info = btoa(atob(input.files.info).replace('2027', '2026'))
  await assert.rejects(publish(bucket, input), /Immutable/)
  assert.equal(bucket.calls.length, 5)
})

test('refuse legacy version, damaged catalogs and indexed releases missing a receipt', async () => {
  const modules = {'goported.com/example': ['v1.2.3']}
  for (const [key, data] of [
    [LEGACY, {schemaVersion: 1, repositories: [{releases: modules}]}],
    [LEGACY, {}], [INDEX, {schemaVersion: 1, modules}], [INDEX, {schemaVersion: 1, modules: {'../bad': []}}],
    [INDEX, {schemaVersion: 1, modules: {'goported.com/other': ['v1.2.3', 'v1.2.3']}}],
  ]) {
    const bucket = new Bucket()
    bucket.seed(key, data)
    await assert.rejects(publish(bucket, sample()))
    assert.equal(bucket.calls.length, 0)
  }
})

test('CAS retries merge a concurrent discovery update without losing historical versions', async () => {
  const bucket = new Bucket()
  const modules = {'goported.com/other': ['v1.0.0'], 'goported.com/example': ['v1.2.4']}
  bucket.before = key => {
    if (key !== INDEX) return
    bucket.before = null
    bucket.seed(INDEX, {schemaVersion: 1, modules})
    return true
  }
  await publish(bucket, sample())
  assert.deepEqual(JSON.parse(bucket.map.get(INDEX)).modules,
    {...modules, 'goported.com/example': ['v1.2.3', 'v1.2.4']})
  assert.ok(bucket.calls.at(-1).onlyIf.etagMatches)
})

test('interrupted index update resumes from immutable receipt', async () => {
  const bucket = new Bucket()
  bucket.before = key => key === INDEX
  await assert.rejects(publish(bucket, sample()), /busy/)
  assert.equal(bucket.map.size, 4)
  bucket.before = null
  await publish(bucket, sample())
  assert.equal(bucket.calls.filter(c => c.key !== INDEX).length, 4)
  assert.ok(bucket.map.has(INDEX))
})

test('equal concurrent uploads survive lock errors, corrupt read-back never becomes visible', async () => {
  for (const corrupt of [false, true]) {
    const bucket = new Bucket()
    bucket.before = (key, bytes) => {
      if (key === INDEX) return
      const data = Buffer.from(bytes)
      if (corrupt) data[0] ^= 1
      bucket.map.set(key, data)
      throw new Error('bucket lock')
    }
    if (!corrupt) {
      await publish(bucket, sample())
      assert.ok(bucket.map.has(INDEX))
    } else {
      await assert.rejects(publish(bucket, sample()), /Immutable/)
      assert.ok(!bucket.map.has(RECEIPT))
      assert.ok(!bucket.map.has(INDEX))
    }
  }
})
