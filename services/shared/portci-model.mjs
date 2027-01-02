// Keep command logs out of the summary feed. Detailed runs are read individually. The site
// sometimes retains only the display label, so handle either representation.
// Columns after the label are validation, receipt, approval and publication.
const phases = new Map([
  ['queued',         ['Queued',             'waiting', 'waiting', 'waiting', 'waiting']],
  ['validating',     ['Validating',         'running', 'waiting', 'waiting', 'waiting']],
  ['failed',         ['Validation failed',  'failed',  'skipped', 'skipped', 'skipped']],
  ['verified',       ['Verified',           'done',    'done',    'skipped', 'skipped']],
  ['pending',        ['Awaiting approval',  'done',    'done',    'waiting', 'waiting']],
  ['approved',       ['Approved',           'done',    'done',    'done',    'waiting']],
  ['publishing',     ['Publishing',         'done',    'done',    'done',    'running']],
  ['published',      ['Published',          'done',    'done',    'done',    'done']],
  ['publish_failed', ['Publication failed', 'done',    'done',    'done',    'failed']]
])
const byLabel = new Map(Array.from(phases, ([state, [label]]) => [label, state]))

function timestamp(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const date = new Date(ms)
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : ''
}

// Each input feeds the first stage. Later nodes follow the order in which
// the runner and controller process the release, including the approval gate.
function graph(mode, title, summary, inputs, stages) {
  const nodes = inputs.map((input, row) => ({
    ...input, kind: 'input', status: mode === 'plan' ? 'planned' : 'done', column: 0,
    row: inputs.length === 2 ? row * 2 : row
  }))
  const edges = inputs.map(input => ({ from: input.id, to: stages[0].id }))
  stages.forEach((stage, i) => {
    nodes.push({ ...stage, column: i + 1, row: 1 })
    if (i) edges.push({ from: stages[i - 1].id, to: stage.id })
  })
  return { mode, title, summary, nodes, edges }
}

export function runModel(run, entries = []) {
  const state = run.state ?? byLabel.get(run.label)
  const dry = run.dry === 1 || run.dry === true || state === 'verified'
  const [label, validation, receipt, approval, publication] = phases.get(state) ??
    ['Unknown', 'unknown', 'unknown', 'unknown', 'unknown']
  const title = `${run.repo} ${run.version}`
  const day = timestamp(run.updated).slice(0, 10)
  const status = (dry ? 'Dry run · ' : 'Release · ') + label
  const summary = day && status.length <= 20 ? status + ' · ' + day : status
  const ref = dry ? 'main' : run.version
  const digest = typeof run.digest === 'string' && /^[a-f0-9]{64}$/.test(run.digest) ? run.digest : ''
  const approved = timestamp(run.approved)
  const stopped = validation === 'failed' ? 'Validation failed before the release could reach this stage.' : ''

  const model = graph('run', title, summary, [
    {
      id: 'tag', code: 'TG', label: 'Git tag', sub: run.version,
      detail: `PortCI recorded tag ${run.version} for ${run.module || run.repo}.`
    },
    {
      id: 'commit', code: '#', label: 'Commit', sub: run.sha.slice(0, 10),
      detail: `The run pins ${run.repo} to commit ${run.sha}.`
    },
    {
      id: 'config', code: 'CI', label: 'Pipeline source', sub: ref,
      detail: `PortCI looks for .goported/ci.yml on ${dry ? 'main for this dry run' : 'the tagged commit ' + run.sha}.`
    }
  ], [
    {
      id: 'validate', kind: 'runner', status: validation, code: 'GO', label: 'Validation',
      sub: 'Source & Go checks',
      detail: validation === 'failed' ? run.error || 'Validation failed. The run summary does not specify which check failed.' :
        'PortCI checks the tagged source, build, tests and Go checksums. The run reports one result for validation and staging.'
    },
    {
      id: 'receipt', kind: 'compare', status: receipt, code: 'ID', label: 'Release receipt',
      sub: digest ? digest.slice(0, 12) : receipt === 'skipped' ? 'No receipt' : '.info · .mod · .zip',
      detail: receipt === 'skipped' ? 'PortCI recorded no release receipt for this run.' :
        'The receipt binds the commit to the .info, .mod and .zip checksums.' +
        (digest ? ` SHA-256 digest ${digest}.` : '') +
        (dry ? ' Dry runs do not store a release in R2.' : '')
    },
    {
      id: 'approval', kind: 'compare', status: dry ? 'skipped' : approval, code: 'OK', label: 'Owner approval',
      sub: approved || 'Commit & digest',
      detail: dry ? 'Dry runs skip owner approval.' : stopped || (approved ? `The owner approved the pinned commit and receipt digest at ${approved}.` :
        'The release owner must approve the exact commit and receipt digest.')
    },
    {
      id: 'publish', kind: 'publish', status: dry ? 'skipped' : publication, code: 'R2', label: 'Publish & verify',
      sub: 'R2 & registry',
      detail: dry ? 'Dry runs skip publication to R2 and verification through the Go repository.' : stopped || (publication === 'failed' ?
        (run.error || 'Publication or verification failed.') + ' The version may already be visible if read-back failed.' :
        'PortCI writes the approved files to R2 and verifies their checksums through repository.goported.com.')
    }
  ])
  if (run.traced && typeof run.id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(run.id)) {
    model.traceId = run.id
  }
  // A historical summary combines checks and staging. A trace can identify
  // the exact operation that failed, including a failed receipt or input.
  const failed = entries.find(entry => entry.status === 'failed')
  const failureAt = failed ? model.nodes.findIndex(node => node.id === failed.node) : -1
  model.nodes.forEach((node, index) => {
    const records = entries.filter(entry => entry.node === node.id)
    if (state === 'failed' && failureAt >= 0) {
      if (index > failureAt) {
        node.status = 'skipped'
        node.detail = 'The pipeline stopped before this stage.'
      } else if (index === failureAt) {
        node.status = 'failed'
        node.detail = failed.error || run.error || 'This stage failed.'
      } else if (node.id === 'validate') {
        node.status = 'done'
        node.detail = 'Source and Go checks completed before staging.'
      }
    }
    if (node.status === 'failed' && (failed?.error || run.error)) node.error = failed?.error || run.error
    if (node.id === 'approval' && approved && node.status === 'done') {
      records.push({node:'approval',label:'Owner approval',status:'done',log:node.detail})
    }
    if (!records.length || node.status === 'skipped') return
    node.trace = records.map(({node: _node, ...record}) => record)
    if (records.every(record => Number.isSafeInteger(record.durationMs))) {
      node.durationMs = records.reduce((sum, item) => sum + item.durationMs, 0)
    }
  })
  return model
}

export const goChecks = new Map([
  ['go.verify', 'go mod verify'], ['go.build', 'go build -o /dev/null ./...'],
  ['go.test', 'go test -count=1 ./...'], ['go.race', 'go test -count=1 -race ./...'], ['go.vet', 'go vet ./...']
])

// Accept the validated goported/v1 preview. Preserve repeated checkouts,
// optional checks and custom stage IDs. A check-only plan ends at its last check.
export function planModel(config, repo) {
  const stages = []
  let steps = 0
  for (const stage of config.stages) {
    steps += stage.steps.length
    const publish = stage.steps[0] === 'approval.owner'
    const staging = stage.steps.includes('go.stage')
    if (publish) {
      stages.push({
        id: 'approval', kind: 'compare', status: 'planned', code: 'OK', label: 'Owner approval', sub: 'approval.owner', commands: ['approval.owner'],
        detail: `The first step of ${stage.id}, approval.owner, requires the owner to approve the commit and receipt digest.`
      })
    }
    const actions = publish ? stage.steps.slice(1) : stage.steps
    stages.push({
      id: 'stage-' + stage.id, kind: publish ? 'publish' : staging ? 'compare' : 'runner', status: 'planned',
      code: publish ? 'R2' : staging ? 'ID' : 'GO', label: stage.id,
      commands: actions.map(step => goChecks.get(step) || step),
      sub: `${actions.length} steps · ${stage.timeout} min`,
      detail: `Stage ${stage.id} has a ${stage.timeout} min timeout. ${publish ? 'After approval, run' : 'Run'} ${actions.join(' → ')}.`
    })
  }
  const count = config.stages.length
  const summary = `${count} ${count === 1 ? 'stage' : 'stages'} · ${steps} steps · Go ${config.go}`
  return graph('plan', (repo || 'PortCI') + ' pipeline', summary, [
    {
      id: 'tag', code: 'TG', label: 'Tag trigger', sub: repo || '.goported/ci.yml',
      detail: `A new Git tag${repo ? ' in ' + repo : ''} triggers “${config.name}” from .goported/ci.yml.`
    },
    {
      id: 'go', code: 'GO', label: 'Go toolchain', sub: 'Go ' + config.go,
      detail: `This plan pins Go ${config.go} for the configured checks.`
    }
  ], stages)
}
