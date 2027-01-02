import test from 'node:test'
import assert from 'node:assert/strict'
import { dashboard } from './dashboard.mjs'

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
  assert.doesNotMatch(page, /<(form|input|script|button)\b/i)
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
