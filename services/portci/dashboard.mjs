import { runModel } from '../shared/portci-model.mjs'
import { portalServiceCss, portalHeader, portalCrumb } from '../shared/portal-theme.mjs';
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

const validRepo = repo => typeof repo === 'string' && /^[a-z0-9][a-z0-9_-]{0,62}$/.test(repo)
const validCommit = run => validRepo(run.repo) && typeof run.sha === 'string' && /^[0-9a-f]{40}$/i.test(run.sha)
const replayable = run => validCommit(run) && typeof run.version === 'string' && !!run.version &&
  states.has(run.state) && (run.dry === 0 || run.dry === 1)

function row(run) {
  const {repo, state, sha, version, updated} = run
  const [label, tone] = states.get(state) || ['Unknown', '']
  const dry = run.dry === 1 || state === 'verified'
  const name = validRepo(repo) ? `<a href="/repo/${repo}">${repo}</a>` : escape(repo)
  const commit = validCommit(run)
    ? `<a href="/repo/${repo}?ref=${sha}" title="${sha}">${sha.slice(0, 10)}</a>` : 'Unavailable'
  return `<li><div class="run">
    <div><strong>${name}</strong> <code>${escape(version)}</code></div>
    <code>${commit}</code>
    <div><span class="pill ${tone}">${label}</span>${dry ? ' <small>Dry run</small>' : ''}</div>
    <div class="updated">${timestamp(updated)}</div>
    ${replayable(run) ? `<button type="button" class="view-run" hidden aria-controls="portci-view"
      aria-label="View ${repo} ${escape(version)} ${dry ? 'dry run' : 'release run'}" aria-pressed="false"
      data-run-model="${escape(JSON.stringify(runModel(run)))}">View run</button>` : ''}
    </div>${state === 'pending' && run.dry === 0 && validCommit(run) ? approval(run) : ''}
    ${run.error && tone === 'bad' ? `<p class="error">${escape(run.error)}</p>` : ''}</li>`
}

// Only expose the controls once the same-origin viewer has loaded. No run data
// enters this module, and switching the selection never calls an operator API.
export const dashboardClient = `import { mountPortCI } from '/ci/view.js'

const panel = document.querySelector('#pipeline')
const host = document.querySelector('#portci-view')
const buttons = document.querySelectorAll('button[data-run-model]')
let selected
let dispose

function showRun(button) {
  if (selected === button) return
  const model = JSON.parse(button.dataset.runModel)
  if (selected) {
    selected.setAttribute('aria-pressed', 'false')
    selected.textContent = 'View run'
    dispose()
  }
  panel.hidden = false
  dispose = mountPortCI(host, model)
  selected = button
  selected.setAttribute('aria-pressed', 'true')
  selected.textContent = 'Viewing'
}

if (buttons.length) {
  showRun(buttons[0])
  for (const button of buttons) {
    button.hidden = false
    button.addEventListener('click', () => {
      showRun(button)
      panel.focus({preventScroll: true})
      panel.scrollIntoView({block: 'start'})
    })
  }
}
`

const css = `
*{box-sizing:border-box}
a,summary{color:var(--accent);text-decoration:none;font-weight:600}a:hover,summary:hover{text-decoration:underline}
h1{margin:0}main>p,.history p,.blockers p,small,.updated,.labels,.metrics{color:var(--muted)}
main>p{margin:3px 0 16px}.history~p{margin-top:14px;font-size:13px}
.history,.blockers,.metrics{background:var(--panel);border:1px solid var(--edge);border-radius:12px;overflow:hidden}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);margin-bottom:28px;font-size:13px;gap:1px;background:var(--edge)}
.metrics div{padding:14px 18px;background:var(--panel)}.metrics strong{display:block;color:var(--ink);font-size:24px;font-variant-numeric:tabular-nums}
#pipeline{margin:0 0 28px;scroll-margin-top:18px}
.pipeline-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
.pipeline-heading h2{font-size:19px;margin:0;padding-left:10px;border-left:3px solid var(--accent)}
.pipeline-heading a{font-size:13px;white-space:nowrap}
.history>h2,.blockers>h2{font-size:17px;margin:0;padding:16px 20px}
.history ul{list-style:none;margin:0;padding:0}
.history li,.labels{padding:14px 20px;border-top:1px solid var(--edge);overflow-wrap:anywhere}
.history li:has([aria-pressed=true]){background:var(--portal-selected);box-shadow:inset 3px 0 var(--accent)}
.run{display:grid;grid-template-columns:2fr minmax(80px,1fr) 1.6fr minmax(145px,1.4fr);gap:12px;align-items:center}
.history:has([aria-pressed=true]) .run{grid-template-columns:2fr minmax(80px,1fr) 1.6fr minmax(145px,1.4fr) 88px}
.view-run{font-family:inherit;font-weight:600;font-size:13px;color:var(--link);background:var(--bg-2);border:1px solid var(--edge-2);border-radius:7px;padding:7px;cursor:pointer}
.view-run:hover,.view-run[aria-pressed=true]{background:var(--glass-hi);border-color:var(--accent)}
.labels{background:var(--bg);font-size:12px;font-weight:600;padding-block:8px}
.updated{text-align:right;font-size:12px;font-variant-numeric:tabular-nums}.history code,.history pre{font:12px/1.6 var(--mono)}
.pill{display:inline-block;font-size:12px;font-weight:650;padding:3px 9px;border-radius:6px;background:var(--bg);background:color-mix(in srgb,currentColor 9%,transparent)}
.ok{color:var(--portal-positive)}.review{color:var(--review)}.bad,.history .error{color:var(--bad)}.active{color:var(--active)}
.blockers{margin-top:18px}
.history details,.blockers details,.history .error{margin:9px 0 0;font-size:13px}summary{width:fit-content;cursor:pointer}details p{margin:8px 0}
.history pre{background:var(--bg);padding:14px;white-space:pre-wrap;border-radius:7px;margin:0}
@media(max-width:760px),(min-width:900px) and (max-width:1080px){
  .metrics{grid-template-columns:1fr 1fr}.metrics div,.history li,.history>h2,.blockers>h2{padding:12px}
  .run,.history:has([aria-pressed=true]) .run{grid-template-columns:1fr auto;gap:6px 10px}
  .labels{display:none}.run>code{text-align:right}.view-run{grid-column:1/-1;min-height:40px;margin-top:4px}
}
`

export function dashboard(runs, coverage, issues=[]) {
  const grouped=new Map()
  for (const {repo,problem} of issues) {
    if (!validRepo(repo)) continue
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
  const hasReplay = ordered.some(replayable)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>PortCI · GoPorted Git</title><style>${css}${portalServiceCss}</style></head>
    <body class="portal-service">${portalHeader('ci','<a href="/ci/runs">Runs JSON</a>')}
    <main class="portal-service-main" id="service-main">${portalCrumb('ci')}<h1>PortCI</h1><p>Repository coverage · ${latest ? 'Last scan ' + timestamp(latest) : 'Waiting for the first scan'}</p>
    <div class="metrics"><div>Configured<strong>${count(configured)} / ${count(total)}</strong></div>
    <div>Scanned<strong>${count(scanned)} / ${count(total)}</strong></div>
    <div>Recent runs awaiting approval<strong>${pending}</strong></div>
    <div>Recent failures<strong>${failed}</strong></div></div>
    ${hasReplay ? `<section id="pipeline" hidden tabindex="-1" aria-labelledby="pipeline-name">
      <div class="pipeline-heading"><h2 id="pipeline-name">Release pipeline</h2><a href="#recent-runs">Recent runs ↓</a></div>
      <div id="portci-view"></div>
    </section>
    <script type="module" src="/ci/dashboard.js"></script>` : ''}
    <section class="history"><h2 id="recent-runs" tabindex="-1">Recent runs</h2>${ordered.length ? `<div class="run labels" aria-hidden="true"><span>Repository and tag</span><span>Commit</span><span>Status</span><span class="updated">Updated</span></div>
    <ul>${ordered.map(row).join('')}</ul>` : '<p style="padding:0 20px">No tag runs recorded yet.</p>'}
    </section>
    ${alerts ? '<section class="blockers"><h2>Release blockers on main</h2>'+alerts+'</section>' : ''}
    <p>Configured repositories have a CI definition. Each new tag must pass validation and owner approval. <a href="/ci/repos">Repository checks</a></p>
    </main></body></html>`
}
