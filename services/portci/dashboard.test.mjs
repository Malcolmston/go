import test from 'node:test'
import assert from 'node:assert/strict'
import { dashboard, dashboardClient } from './dashboard.mjs'
import { runModel } from '../shared/portci-model.mjs'

const coverage = {total: 106, scanned: 105, configured: 104, latest: Date.UTC(2027,0,1,12)}
const run = {
  id: '01abcdef-23ab-4567-89ab-012345678abc', repo: 'react-cli', version: 'v1.2.0',
  sha: 'a'.repeat(40), state: 'pending', dry: 0, digest: 'b'.repeat(64), updated: coverage.latest
}

test('public index shows counts, last scan in UTC, empty state and navigation', () => {
  const page = dashboard([], coverage)
  for (const s of ['104 / 106', '105 / 106', '2027-01-01 12:00 UTC', 'href="https://git.goported.com/"',
    'href="/ci/runs"', 'aria-current="page"', 'No tag runs recorded yet.']) assert.ok(page.includes(s), s)
  assert.match(dashboard([], {...coverage, latest: null}), /Waiting for the first scan/)
  assert.doesNotMatch(page, /<(form|input|script|iframe|link)\b|GOPORTED_TOKEN/i)
})

test('approval requires owner review and pins the exact commit and digest', () => {
  const page = dashboard([run], coverage)
  for (const s of ['href="/repo/react-cli"', `href="/repo/react-cli?ref=${run.sha}"`,
    '<summary>Review for approval', `POST https://git.goported.com/ci/runs/${run.id}/approve`,
    'Authorization: Bearer $GOPORTED_TOKEN', '--header @-',
    JSON.stringify({commit: run.sha, digest: run.digest})]) assert.ok(page.includes(s), s)
  assert.doesNotMatch(page, /<(form|input|iframe)\b|\son\w+=|javascript:/i)
  assert.deepEqual(page.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi), [
    '<script type="module" src="/ci/dashboard.js"></script>'
  ])
  assert.equal(page.match(/<button\b/gi).length, 1)
  assert.match(page, /<button type="button" class="view-run" hidden aria-controls="portci-view"/)
  assert.match(dashboardClient, /^import \{ mountPortCI \} from '\/ci\/view\.js'/)
  assert.doesNotMatch(dashboardClient, /GOPORTED_TOKEN|\/approve|\/retry|innerHTML|fetch\(/)
})

test('malformed, dry and nonpending rows cannot offer approval', () => {
  for (const patch of [{dry: 1}, {dry: undefined}, {sha: run.sha.slice(1)}, {digest: null},
    {digest: run.digest + "'"}, {repo: '../ci'}, {id: run.id + ';echo'}, {state: 'verified'},
    {state: 'approved'}, {state: 'published'}, {state: 'failed'}, {state: 'publish_failed'},
    {state: 'queued'}, {state: 'publishing'}, {state: 'validating'}, {state: 'constructor'}]) {
    const page = dashboard([{...run, ...patch}], coverage)
    assert.doesNotMatch(page, /GOPORTED_TOKEN|\/approve|<details>/)
  }
})

test('newest runs first, dry verification is distinct from publication', () => {
  const rows = [{...run, state: 'verified', dry: 1}, {...run, state: 'published',
    version: 'v1.3.0', updated: run.updated + 1}]
  const page = dashboard(rows, coverage)
  assert.ok(page.indexOf('v1.3.0') < page.indexOf('v1.2.0'))
  assert.match(page, /Published[\s\S]+Verified[\s\S]+Dry run/)
  assert.equal(rows[0].version, 'v1.2.0')
})

test('escapes untrusted run values and ignores nonnumeric counts', () => {
  const payload = '<script>alert("bad")</script>'
  const page = dashboard([{...run, repo: payload, state: 'failed', version: payload,
    error: payload, updated: payload}], {...coverage, configured: payload})
  assert.doesNotMatch(page, /<script|href="\/repo\//)
  assert.match(page, /&lt;script&gt;alert\(&quot;bad&quot;\)&lt;\/script&gt;/)
  assert.match(page, /Validation failed/)
})

test('groups missing license checks with links to hosted source', () => {
  const page=dashboard([], coverage, ['axios','redis'].map(repo=>({repo,problem:'Missing root license file'})))
  assert.match(page,/Missing root license file \(2\)/)
  assert.match(page,/href="\/repo\/axios"/)
  assert.match(page,/href="\/repo\/redis"/)
})

// Decode a single HTML attribute as the browser would, without interpreting
// entity-like sequences in the original run values a second time.
function runModels(page) {
  const entities = {amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"}
  return [...page.matchAll(/data-run-model="([^"]+)"/g)].map(([, encoded]) =>
    JSON.parse(encoded.replace(/&(amp|lt|gt|quot|#39);/g, (_, key) => entities[key])))
}

test('one shared viewer uses the latest replayable run first and keeps older runs selectable', () => {
  const latest = {...run, version: 'v2.0.0', state: 'verified', dry: 1, updated: run.updated + 1}
  const page = dashboard([run, latest, {...run, sha: 'invalid', updated: run.updated + 2}], coverage)
  assert.equal(page.match(/id="portci-view"/g).length, 1)
  assert.ok(page.indexOf('id="portci-view"') < page.indexOf('id="recent-runs"'))
  assert.deepEqual(runModels(page), [runModel(latest), runModel(run)])
  assert.match(page, /aria-label="View react-cli v2.0.0 dry run"/)
  assert.match(page, /aria-label="View react-cli v1.2.0 release run"/)
  assert.doesNotMatch(dashboard([{...run, sha: ''}], coverage), /<script|<button|id="pipeline"/)
})

test('model attributes escape hostile text and omit nonpublic fields', () => {
  const payload = `'"><img src=x onerror="alert(1)">&quot;<script>unsafe()</script>`
  const failed = {...run, version: payload, state: 'failed', error: payload,
    owner: 'private-owner', lease: 'private-lease'}
  const page = dashboard([failed], coverage)
  assert.equal(page.match(/<script\b/gi).length, 1)
  assert.doesNotMatch(page, /<img|<script>|private-owner|private-lease/i)
  assert.deepEqual(runModels(page), [runModel(failed)])
})
