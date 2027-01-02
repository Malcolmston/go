// PortCI's private R2 writer. Only call with a trusted runner's staged result
// after checking approval of that exact result. Never forward an HTTP body here.
const LEGACY = 'catalog/v1.json'
const INDEX = 'release-index/v1/catalog.json'
const PREFIX = 'release-content/v1/'
const LIMIT = 16 * 1024 * 1024
const MODULE = /^goported\.com\/[a-z0-9][a-z0-9_-]{0,62}(?:\/v([2-9]|[1-9]\d+))?$/
const VERSION = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?$/
const HASH = /^h1:[A-Za-z0-9+/]{43}=$/
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', {fatal: true})
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const keysAre = (x, keys) => isObject(x) && Object.keys(x).length === keys.length &&
  keys.every(k => Object.hasOwn(x, k))

function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

function valid(module, version) {
  const path = typeof module === 'string' && MODULE.exec(module)
  const v = typeof version === 'string' && version.length <= 128 && VERSION.exec(version)
  return !!(path && v && (path[1] ? path[1] === v[1] : ['0','1'].includes(v[1])) &&
    !v[4]?.split('.').some(n => /^0\d+$/.test(n)))
}

// Match the existing Python publisher's sorted compact JSON plus final newline.
// Validated receipt and index fields are all ASCII.
function canonical(value) {
  const json = JSON.stringify(value, (_, v) => isObject(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v)
  return encoder.encode(json + '\n')
}

async function sha(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('')
}

function decode(value) {
  check(typeof value === 'string' && value.length && value.length % 4 === 0 &&
    value.length <= 4 * Math.ceil(LIMIT / 3), 'Invalid or oversized base64 artifact')
  const raw = atob(value)
  check(btoa(raw) === value, 'Noncanonical base64 artifact')
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function prepare({module, version, commit, source, files}) {
  check(valid(module, version) && typeof commit === 'string' && /^[a-f0-9]{40}$/.test(commit),
    'Invalid module, version or commit')
  check(keysAre(source, ['module', 'version', 'commit', 'sum', 'goModSum']) &&
    module === source.module && version === source.version && commit === source.commit &&
    [source.sum, source.goModSum].every(s => typeof s === 'string' && HASH.test(s) &&
      btoa(atob(s.slice(3))) === s.slice(3)), 'Stage does not match requested release')
  check(keysAre(files, ['info', 'mod', 'zip']), 'Incomplete or unexpected release artifacts')
  const receipt = {schemaVersion: 1, ...source, files: {}}
  const blobs = new Map()
  let size = 0
  for (const ext of ['info', 'mod', 'zip']) {
    const bytes = decode(files[ext])
    size += bytes.length
    check(size <= LIMIT, 'Stage too large')
    const sha256 = await sha(bytes)
    if (ext === 'info') {
      const info = JSON.parse(decoder.decode(bytes))
      check(info?.Version === version && typeof info.Time === 'string' &&
        Number.isFinite(Date.parse(info.Time)), 'Invalid version metadata')
    }
    if (ext === 'mod') {
      const sum = await crypto.subtle.digest('SHA-256', encoder.encode(sha256 + '  go.mod\n'))
      check('h1:' + btoa(String.fromCharCode(...new Uint8Array(sum))) === source.goModSum,
        'go.mod checksum mismatch')
    }
    if (ext === 'zip') {
      // The trusted Go stager computes the full h1 over uncompressed members.
      // This quick check binds the archive prefix to the approved module/tag.
      const prefix = encoder.encode(module + '@' + version + '/')
      check(bytes.length > 30 + prefix.length &&
        new DataView(bytes.buffer).getUint32(0, true) === 0x04034b50 &&
        new DataView(bytes.buffer).getUint16(26, true) >= prefix.length &&
        prefix.every((b, i) => bytes[30 + i] === b), 'Invalid module zip prefix')
    }
    receipt.files[ext] = {sha256, size: bytes.length}
    blobs.set(sha256, bytes)
  }
  return {receipt, blobs}
}

export async function stageReceipt(input) {
  return (await prepare(input)).receipt
}

async function get(bucket, key, limit) {
  const obj = await bucket.get(key)
  if (obj === null) return null
  if (!Number.isSafeInteger(obj.size) || obj.size < 1 || obj.size > limit) {
    await obj.body?.cancel()
    throw new Error('Invalid stored object size')
  }
  const bytes = new Uint8Array(await obj.arrayBuffer())
  check(bytes.length === obj.size, 'Incomplete R2 read')
  return {bytes, etag: obj.etag}
}

async function checkLegacy(bucket, module, version) {
  const obj = await get(bucket, LEGACY, LIMIT)
  if (!obj) return
  const legacy = JSON.parse(decoder.decode(obj.bytes))
  check(legacy?.schemaVersion === 1 && Array.isArray(legacy.repositories), 'Invalid legacy catalog')
  for (const repo of legacy.repositories) {
    check(isObject(repo) && (repo.releases === undefined || isObject(repo.releases)), 'Invalid legacy entry')
    const versions = repo.releases?.[module]
    if (versions === undefined) continue
    check(Array.isArray(versions), 'Invalid legacy versions')
    check(!versions.includes(version), 'Already published in legacy catalog')
  }
}

async function indexState(bucket) {
  const obj = await get(bucket, INDEX, LIMIT)
  if (!obj) return {index: {schemaVersion: 1, modules: {}}, onlyIf: {etagDoesNotMatch: '*'}}
  const index = JSON.parse(decoder.decode(obj.bytes))
  check(typeof obj.etag === 'string' && obj.etag && obj.etag !== '*' &&
    keysAre(index, ['schemaVersion', 'modules']) && index.schemaVersion === 1 &&
    isObject(index.modules) && Object.keys(index.modules).length <= 5000, 'Malformed release index')
  for (const [path, versions] of Object.entries(index.modules)) {
    check(MODULE.test(path) && Array.isArray(versions) && versions.length <= 100000 &&
      new Set(versions).size === versions.length && versions.every(v => valid(path, v)),
      'Invalid version index')
  }
  return {index, onlyIf: {etagMatches: obj.etag}}
}

async function matches(bucket, key, size, digest) {
  const old = await get(bucket, key, size)
  if (!old) return false
  check(old.bytes.length === size && await sha(old.bytes) === digest,
    'Immutable release content conflict or failed read-back')
  return true
}

async function immutable(bucket, key, bytes, digest) {
  if (await matches(bucket, key, bytes.length, digest)) return
  try {
    await bucket.put(key, bytes, {onlyIf: {etagDoesNotMatch: '*'}, sha256: digest})
  } catch (err) {
    // A concurrent writer can commit first. Bucket locks can throw before
    // evaluating the create-only condition. Accept only the exact same bytes.
    if (!(await matches(bucket, key, bytes.length, digest))) throw err
    return
  }
  check(await matches(bucket, key, bytes.length, digest), 'Missing object after creation')
}

export async function publish(bucket, input) {
  const {receipt, blobs} = await prepare(input)
  const {module, version} = receipt
  await checkLegacy(bucket, module, version)
  const key = PREFIX + 'receipts/' + module + '/' + version + '.json'
  const bytes = canonical(receipt)
  const digest = await sha(bytes)
  const initial = await indexState(bucket)
  const exists = await matches(bucket, key, bytes.length, digest)
  check(exists || !initial.index.modules[module]?.includes(version), 'Indexed version lacks a receipt')

  // Make every referenced blob durable before creating the commit receipt.
  // Until the mutable discovery index is updated, the release is invisible.
  for (const [hash, blob] of blobs) await immutable(bucket, PREFIX + 'blobs/' + hash, blob, hash)
  if (!exists) await immutable(bucket, key, bytes, digest)
  for (let attempt = 0; attempt < 12; attempt++) {
    const {index, onlyIf} = attempt === 0 ? initial : await indexState(bucket)
    const versions = index.modules[module] ??= []
    if (versions.includes(version)) return receipt
    check(versions.length < 100000 && Object.keys(index.modules).length <= 5000, 'Release index full')
    versions.push(version)
    versions.sort()
    const body = canonical(index)
    check(body.length <= LIMIT, 'Release index too large')
    if (await bucket.put(INDEX, body, {onlyIf, sha256: await sha(body)})) return receipt
  }
  throw new Error('Registry busy, retry the approved release')
}
