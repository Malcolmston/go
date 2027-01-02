import test from 'node:test'
import assert from 'node:assert/strict'
import { planModel, runModel } from './portci-model.mjs'

const run = {
  repo: 'uuid', version: 'v2.0.0', sha: 'a'.repeat(40),
  updated: Date.UTC(2027, 0, 1, 12), dry: 0
}

const plan = {
  name: 'GoPorted verified release publishing', go: '1.25.2',
  stages: [
    { id: 'validate', timeout: 25, steps: ['git.checkout', 'go.verify', 'go.build', 'go.test'] },
    { id: 'stage', timeout: 25, steps: ['git.checkout', 'go.stage'] },
    { id: 'publish', timeout: 15, steps: ['approval.owner', 'r2.publish', 'registry.verify'] }
  ]
}

function checkGraph(graph) {
  assert.deepEqual(JSON.parse(JSON.stringify(graph)), graph)
  const ids = graph.nodes.map(node => node.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(graph.nodes.map(n => [n.column, n.row].join(','))).size, ids.length)
  for (const node of graph.nodes) {
    for (const field of ['code', 'label', 'sub', 'detail']) assert.ok(node[field].trim())
    for (const index of [node.column, node.row]) assert.ok(Number.isInteger(index) && index >= 0)
    if (node.kind !== 'input') assert.ok(graph.edges.some(edge => edge.to === node.id))
    if (node !== graph.nodes.at(-1)) assert.ok(graph.edges.some(edge => edge.from === node.id))
  }
  for (const { from, to } of graph.edges) {
    assert.ok(ids.includes(from) && ids.indexOf(from) < ids.indexOf(to))
  }
}

test('public states and display labels give the same ordered release phases', () => {
  const cases = [
    ['queued', 'Queued', 'waiting waiting waiting waiting'],
    ['validating', 'Validating', 'running waiting waiting waiting'],
    ['failed', 'Validation failed', 'failed skipped skipped skipped'],
    ['verified', 'Verified', 'done done skipped skipped'],
    ['pending', 'Awaiting approval', 'done done waiting waiting'],
    ['approved', 'Approved', 'done done done waiting'],
    ['publishing', 'Publishing', 'done done done running'],
    ['published', 'Published', 'done done done done'],
    ['publish_failed', 'Publication failed', 'done done done failed'],
    ['constructor', 'Unknown', 'unknown unknown unknown unknown']
  ]
  for (const [state, label, expected] of cases) {
    const dry = state === 'verified'
    const graph = runModel({ ...run, state, dry: Number(dry) })
    checkGraph(graph)
    assert.equal(graph.mode, 'run')
    assert.deepEqual(graph, runModel({ ...run, label, dry }))
    assert.ok(graph.summary.includes(label))
    const phases = graph.nodes.filter(n => n.kind !== 'input')
    assert.deepEqual(phases.map(n => n.id), ['validate', 'receipt', 'approval', 'publish'])
    assert.equal(phases.map(n => n.status).join(' '), expected)
  }
})

test('a verified dry run identifies the pinned source and receipt without claiming publication', () => {
  const digest = 'b'.repeat(64)
  const graph = runModel({ ...run, state: 'verified', dry: 1, module: 'goported.com/uuid/v2', digest })
  assert.equal(graph.title, 'uuid v2.0.0')
  assert.equal(graph.summary, 'Dry run · Verified · 2027-01-01')
  const node = id => graph.nodes.find(n => n.id === id)
  assert.ok(node('tag').detail.includes('goported.com/uuid/v2'))
  assert.ok(node('commit').detail.includes(run.sha))
  assert.equal(node('config').sub, 'main')
  assert.ok(node('receipt').detail.includes(digest))
  assert.equal(node('publish').status, 'skipped')
})

test('validation errors remain distinct from publication and read-back failures', () => {
  const error = 'go.stage (source and public Go checksum) failed'
  const failed = runModel({ ...run, state: 'failed', error, dry: 1 })
  assert.equal(failed.nodes.find(n => n.status === 'failed').detail, error)
  assert.equal(failed.nodes.find(n => n.id === 'receipt').status, 'skipped')
  const publish = runModel({ ...run, state: 'publish_failed', approved: run.updated, error: 'Registry read-back failed for .mod' })
  assert.equal(publish.nodes.find(n => n.id === 'config').sub, run.version)
  assert.match(publish.nodes.find(n => n.id === 'approval').detail, /2027-01-01 12:00 UTC/)
  assert.match(publish.nodes.find(n => n.status === 'failed').detail, /Registry read-back failed for \.mod/)
})

test('release plan uses the actual ordered steps and stage timeouts', () => {
  const graph = planModel(plan, 'uuid')
  checkGraph(graph)
  assert.equal(graph.mode, 'plan')
  assert.equal(graph.title, 'uuid pipeline')
  assert.ok(graph.nodes[0].detail.includes(plan.name))
  assert.equal(graph.summary, '3 stages · 9 steps · Go 1.25.2')
  assert.ok(graph.nodes.every(node => node.status === 'planned'))
  assert.deepEqual(graph.nodes.map(n => n.id), ['tag', 'go', 'stage-validate', 'stage-stage', 'approval', 'stage-publish'])
  assert.match(graph.nodes[2].detail, /25 min.*git\.checkout → go\.verify → go\.build → go\.test/)
  assert.match(graph.nodes[3].detail, /git\.checkout → go\.stage/)
  assert.match(graph.nodes[4].detail, /approval\.owner/)
  assert.match(graph.nodes[5].detail, /15 min.*r2\.publish → registry\.verify/)
})

test('check-only plans keep custom stage names, optional checks and repeated checkout', () => {
  const quality = { id: 'approval', timeout: 40, steps: ['git.checkout', 'go.vet', 'go.race'] }
  const graph = planModel({ ...plan, stages: [plan.stages[0], quality] })
  checkGraph(graph)
  assert.equal(graph.summary, '2 stages · 7 steps · Go 1.25.2')
  assert.ok(!graph.nodes.some(node => node.kind === 'publish' || node.id === 'approval'))
  assert.equal(graph.nodes.at(-1).label, 'approval')
  assert.match(graph.nodes.at(-1).detail, /40 min.*git\.checkout → go\.vet → go\.race/)
  assert.ok(graph.edges.some(edge => edge.from === 'stage-validate' && edge.to === 'stage-approval'))
})
