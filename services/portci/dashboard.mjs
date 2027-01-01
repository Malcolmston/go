// Public, read-only PortCI view. Approval is an authenticated operator action.
const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0
const states = new Map([
  ['queued', ['Queued', '']], ['validating', ['Validating', 'active']],
  ['failed', ['Validation failed', 'bad']], ['pending', ['Awaiting approval', 'review']],
  ['approved', ['Approved', 'active']], ['publishing', ['Publishing', 'active']],
  ['published', ['Published', 'ok']], ['publish_failed', ['Publication failed', 'bad']],
  ['verified', ['Verified', 'ok']]
])

function timestamp(ms) {
  const d = new Date(count(ms))
  if (!d.getTime()) return 'No timestamp'
  const iso = d.toISOString()
  return `<time datetime="${iso}">${iso.slice(0, 16).replace('T', ' ')} UTC</time>`
}

function approval({id, sha, digest}) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
      !/^[0-9a-f]{64}$/i.test(digest)) return '<small>Approval details unavailable</small>'
  // Read the bearer header from stdin to keep it out of the process argument list.
  return `<details><summary>Review for approval</summary>
    <p>Only the release owner should run this command. First review the tagged code and confirm the commit and receipt digest. Use a trusted terminal with <code>GOPORTED_TOKEN</code> set.</p>
    <pre><code>curl --fail-with-body --request POST https://git.goported.com/ci/runs/${id}/approve \\
  --header 'Content-Type: application/json' --header @- \\
  --data '{"commit":"${sha}","digest":"${digest}"}' &lt;&lt;EOF
Authorization: Bearer $GOPORTED_TOKEN
EOF</code></pre></details>`
}

function row(run) {
  const {repo, state, sha, version, updated} = run
  const [label, tone] = states.get(state) || ['Unknown', '']
  const validRepo = /^[a-z0-9][a-z0-9_-]{0,62}$/.test(repo)
  const validCommit = validRepo && /^[0-9a-f]{40}$/i.test(sha)
  const dry = run.dry === 1 || state === 'verified'
  const name = validRepo ? `<a href="/repo/${repo}">${repo}</a>` : escape(repo)
  const commit = validCommit
    ? `<a href="/repo/${repo}?ref=${sha}" title="${sha}">${sha.slice(0, 10)}</a>` : 'Unavailable'
  return `<li><div class="run">
    <div><strong>${name}</strong> <code>${escape(version)}</code></div>
    <code>${commit}</code>
    <div><span class="pill ${tone}">${label}</span>${dry ? ' <small>Dry run</small>' : ''}</div>
    <div class="updated">${timestamp(updated)}</div>
    </div>${state === 'pending' && run.dry === 0 && validCommit ? approval(run) : ''}
    ${run.error && tone === 'bad' ? `<p class="error">${escape(run.error)}</p>` : ''}</li>`
}

const css = `
:root{color-scheme:light;--bg:#f8f9f6;--panel:#fff;--ink:#172721;--muted:#53685e;--edge:#dde5df;--accent:#126747;--tint:#e7f3ed;--bad:#a32728;--review:#855002;--active:#2059a2}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 system-ui,-apple-system,sans-serif}
a,summary{color:var(--accent);text-decoration:none;font-weight:600}a:hover,summary:hover{text-decoration:underline}
header,section,.metrics{background:var(--panel)}header{border-bottom:1px solid var(--edge)}
nav,main{max-width:1180px;margin:auto;padding:15px 24px}nav{display:flex;gap:22px;align-items:center}
.brand{margin-right:auto;font-size:19px;letter-spacing:-.6px;color:var(--ink);font-weight:750}
.brand b{display:inline-grid;place-items:center;background:#154d39;color:white;border-radius:9px;width:34px;height:34px;margin-right:10px;font-family:monospace}
main{padding-block:32px}h1{font-size:32px;margin:0;letter-spacing:-1px}p,small,.updated,.labels,.metrics{color:var(--muted)}
p{margin:3px 0 16px}section,.metrics{border:1px solid var(--edge);border-radius:12px;overflow:hidden}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);margin-bottom:28px;font-size:13px;gap:1px;background:var(--edge)}
.metrics div{padding:16px 20px;background:var(--panel)}.metrics strong{display:block;color:var(--ink);font-size:24px;font-variant-numeric:tabular-nums}
h2{font-size:17px;margin:0;padding:16px 20px}ul{list-style:none;margin:0;padding:0}li,.labels{padding:14px 20px;border-top:1px solid var(--edge);overflow-wrap:anywhere}
.run{display:grid;grid-template-columns:2fr 1fr 1.6fr 1.4fr;gap:10px;align-items:center}
.labels{background:var(--bg);font-size:12px;font-weight:600;padding-block:8px}
.updated{text-align:right;font-size:12px;font-variant-numeric:tabular-nums}code,pre{font:12px/1.6 ui-monospace,Menlo,monospace}
.pill{display:inline-block;font-size:12px;font-weight:650;padding:3px 9px;border-radius:6px;background:var(--bg);background:color-mix(in srgb,currentColor 9%,transparent)}
.ok{color:var(--accent)}.review{color:var(--review)}.bad,.error{color:var(--bad)}.active{color:var(--active)}
details,.error{margin:9px 0 0;font-size:13px}summary{width:fit-content;cursor:pointer}details p{margin:8px 0}
pre{background:var(--bg);padding:14px;white-space:pre-wrap;border-radius:7px;margin:0}
@media(max-width:760px){nav,main{padding:14px;gap:10px}nav{font-size:12px}.brand{font-size:15px}.brand b{width:27px;height:27px;margin-right:5px}
.metrics{grid-template-columns:1fr 1fr}.metrics div,li,h2{padding:12px}.run{grid-template-columns:1fr auto;gap:5px}.labels{display:none}.updated{align-self:center}.run>code{text-align:right}}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#101a16;--panel:#182620;--ink:#e5eee8;--muted:#adc0b6;--edge:#304239;--accent:#8bd6b0;--bad:#ffa5a5;--review:#ffd38c;--active:#9fcbff}}`

export function dashboard(runs, coverage, issues=[]) {
  const grouped=new Map()
  for (const {repo,problem} of issues) {
    if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(repo)) continue
    if (!grouped.has(problem)) grouped.set(problem,[])
    grouped.get(problem).push('<a href="/repo/'+repo+'">'+repo+'</a>')
  }
  const alerts=[...grouped.entries()].map(([reason,links])=>
    '<details style="padding:0 18px 12px"><summary class="review">'+escape(reason)+' ('+links.length+')</summary><p style="line-height:2">'+links.join(' · ')+'</p></details>'
  ).join('')
  const {total, configured, scanned, latest} = coverage
  const pending = runs.filter(r => r.state === 'pending' && r.dry === 0).length
  const failed = runs.filter(r => r.state === 'failed' || r.state === 'publish_failed').length
  const ordered = [...runs].sort((a,b) => count(b.updated) - count(a.updated))
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>PortCI · GoPorted Git</title><style>${css}</style></head>
    <body><header><nav aria-label="Primary"><a class="brand" href="/"><b>g.</b>GoPorted Git</a>
    <a href="/">Repositories</a><a href="/ci/runs">Runs JSON</a></nav></header>
    <main><h1>PortCI</h1><p>Repository coverage · ${latest ? 'Last scan ' + timestamp(latest) : 'Waiting for the first scan'}</p>
    <div class="metrics"><div>Configured<strong>${count(configured)} / ${count(total)}</strong></div>
    <div>Scanned<strong>${count(scanned)} / ${count(total)}</strong></div>
    <div>Recent runs awaiting approval<strong>${pending}</strong></div>
    <div>Recent failures<strong>${failed}</strong></div></div>
    <section><h2>Recent runs</h2>${ordered.length ? `<div class="run labels" aria-hidden="true"><span>Repository and tag</span><span>Commit</span><span>Status</span><span class="updated">Updated</span></div>
    <ul>${ordered.map(row).join('')}</ul>` : '<p style="padding:0 20px">No tag runs recorded yet.</p>'}
    </section>
    ${alerts ? '<section style="margin-top:18px"><h2>Release blockers on main</h2>'+alerts+'</section>' : ''}
    <p>Configured repositories have a CI definition. Each new tag must pass validation and owner approval. <a href="/ci/repos">Repository checks</a></p>
    </main></body></html>`
}
