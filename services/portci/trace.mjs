import { runModel } from '../shared/portci-model.mjs'

// The runner is a separate trust boundary. Only admit public fields from the
// supported command records. Never serialize a job, its inputs or artifacts.
const text = (value, length) => typeof value === 'string' ? value.slice(0, length)
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '') : ''
const labelPattern = /^(git\.checkout \(repository, license, tag, main ancestry\)|cache setup|dependency download|go\.(verify|build|test|race|vet|stage \(source and public Go checksum\)))$/

export function recordRunner(entries, trace) {
  if (!Array.isArray(trace)) return
  let remaining = 64000
  for (const row of trace.slice(0, 80)) {
    if (!row || typeof row.label !== 'string' || !labelPattern.test(row.label) ||
        typeof row.command !== 'string' || !row.command ||
        !Number.isSafeInteger(row.durationMs) || row.durationMs < 0 ||
        (row.exitCode !== null && !Number.isSafeInteger(row.exitCode)) ||
        !['done','failed'].includes(row.status)) continue
    const entry = {
      node:row.label.startsWith('go.stage') ? 'receipt' : 'validate',
      label:row.label, status:row.status, command:text(row.command, 900),
      durationMs:row.durationMs, exitCode:row.exitCode,
      log:text(row.log, 2048)
    }
    if (row.truncated || row.log?.length > 2048) entry.truncated = true
    if (row.status === 'failed') entry.error = text(row.error, 256) || row.label + ' failed'
    remaining -= JSON.stringify(entry).length
    if (remaining < 0) break
    entries.push(entry)
  }
}

// Operations performed in the Worker have no shell, stdout or exit code.
export async function observe(entries, node, label, operation, summary) {
  if (!entries) return operation()
  const start = Date.now()
  const entry = {node, label}
  try {
    const result = await operation()
    entry.status = 'done'
    entry.log = typeof summary === 'function' ? summary(result) : summary
    return result
  } catch (error) {
    entry.status = 'failed'
    // Internal errors may include storage keys or credentials. Public errors
    // are attached by the controller after applying its existing allowlist.
    throw error
  } finally {
    entry.durationMs = Math.max(0, Date.now() - start)
    entries.push(entry)
  }
}

export function recordFailure(entries, node, reason) {
  const last = entries.at(-1)
  if (last?.status === 'failed') last.error ||= reason
  else entries.push({node, label:'Controller', status:'failed', error:reason})
}

// One current validation and publication attempt per run. Claim fencing and
// the state transition share a D1 transaction, including on a lease takeover.
export function traceStatement(db, id, lease, publishing, entries) {
  return db.prepare('INSERT OR REPLACE INTO run_traces(run_id,phase,entries) ' +
    'SELECT id,?,? FROM runs WHERE id=? AND lease=?')
    .bind(publishing ? 'publish' : 'validate', JSON.stringify(entries), id, lease)
}

export async function traceResponse(env, id, request) {
  const run = await env.DB.prepare(
    'SELECT id,repo,module,version,sha,state,dry,digest,updated,approved,error FROM runs WHERE id=?'
  ).bind(id).first()
  const headers = {
    'content-type':'application/json; charset=utf-8',
    'cache-control':'no-store', 'x-content-type-options':'nosniff',
    'access-control-allow-origin':'https://goported.com'
  }
  if (!run) return Response.json({error:'Unknown run'}, {status:404, headers})
  const rows = await env.DB.prepare(
    'SELECT phase,entries FROM run_traces WHERE run_id=? AND EXISTS(SELECT 1 FROM runs WHERE id=? AND updated=? AND state=?)'
  ).bind(id,id,run.updated,run.state).all()
  const entries = rows.results.flatMap(row => {
    // A retry must never inherit failed commands from an earlier attempt.
    const finished = row.phase === 'publish'
      ? ['published','publish_failed'].includes(run.state)
      : !['queued','validating'].includes(run.state)
    return finished ? JSON.parse(row.entries) : []
  })
  return new Response(request.method === 'HEAD' ? null : JSON.stringify({
    id:run.id, model:runModel(run, entries)
  }), {headers})
}
