'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import '../../../src/components/Parity.css';
import { ReleaseMenu } from '../../../src/components/ReleaseMenu';
import './gaps.css';
import '../../parity-score.css';

type Inventory = { match: number; differs: number; missing: number; untested: number; extra: number };
export type GapRow = {
  library: string;
  repository: string;
  pin: string;
  priority: number;
  upstream: string | null;
  reportedCases: number | null;
  reportedMatches: number | null;
  reportedMismatches: number | null;
  reportedDeviations: number | null;
  inventory: Inventory | null;
  inventoryRows: number | null;
  flags: string[];
  examples: { missing: string[]; differs: string[]; untested: string[] };
  route: string | null;
  discovery?: { package: string; version: string; names: number; candidates: number | null }[];
  current: { match: number; total: number; mismatch: number; deviations: number; module: string } | null;
};

const priorityNames = ['P0 · Critical evidence / requested', 'P1 · Large known gaps', 'P2 · Inventory needed', 'P3 · Smaller measured backlog'];
const flagNames: Record<string, string> = {
  'no-case-report': 'No saved tests',
  'no-status-inventory': 'No classified API inventory',
  'case-counts-do-not-reconcile': 'Case counts do not reconcile',
  'indirect-oracle': 'Original not directly tested',
  'no-direct-upstream': 'Go-native; no single upstream',
  'check-port-pin': 'Verify exact Go revision tested',
};

function n(value: number | null | undefined) {
  return value == null ? '—' : value.toLocaleString();
}

export default function GapDashboard({ rows, baseline, generatedAt }: { rows: GapRow[]; baseline: string; generatedAt: string }) {
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('');
  const [sort, setSort] = useState('priority');
  const [scope, setScope] = useState('all');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(r =>
      (!priority || String(r.priority) === priority) &&
      (scope === 'all' || (scope === 'unknown' ? !r.inventory : r.inventory !== null)) &&
      (!q || [r.library, r.upstream ?? '', ...r.flags, ...Object.values(r.examples).flat()].some(s => s.toLowerCase().includes(q)))
    ).sort((a,b) => {
      if (sort === 'name') return a.library.localeCompare(b.library);
      if (sort === 'missing') return (b.inventory?.missing ?? -1) - (a.inventory?.missing ?? -1) || a.library.localeCompare(b.library);
      if (sort === 'mismatch') return (b.reportedMismatches ?? -1) - (a.reportedMismatches ?? -1) || a.library.localeCompare(b.library);
      return a.priority-b.priority || (b.inventory?.missing ?? -1)-(a.inventory?.missing ?? -1) || (b.reportedMismatches ?? -1)-(a.reportedMismatches ?? -1) || a.library.localeCompare(b.library);
    });
  }, [rows, query, priority, sort, scope]);

  return <section className="view active gap-view">
    <Link href="/parity">← Parity overview</Link>
    <h1>API gap audit</h1>
    <p className="muted">Find where the ports diverge from the originals, which APIs are missing, and which libraries still need a complete inventory. Passing a small test suite is not complete API parity.</p>
    <div className="gap-stats">
      <div><strong>{rows.length}</strong><span>Libraries reviewed</span></div>
      <div><strong>{rows.filter(r => r.reportedCases !== null).length}</strong><span>Saved case reports</span></div>
      <div><strong>{rows.filter(r => r.inventory !== null).length}</strong><span>Classified inventories</span></div>
      <div><strong>{rows.filter(r => r.priority <= 1).length}</strong><span>High-priority backlog</span></div>
    </div>
    <div className="note">
      <b>Baseline:</b> <a href={'https://github.com/Malcolmston/go/commit/' + baseline}>{baseline.slice(0,12)}</a>. Inventory rows may group multiple symbols and are not a percentage of the upstream.
      The audit is a saved baseline; current site reports (when available) are identified separately in each row. Neither is a fresh live execution.
      {' '}<a href="https://github.com/Malcolmston/go/blob/main/docs/PORT-GAP-AUDIT.md">Full report</a>{' · '}
      <a href="https://github.com/Malcolmston/go/actions/workflows/api-gap-inventory.yml">Refresh inventory</a>{' · '}
      <a href="https://github.com/Malcolmston/go/actions/workflows/live-parity.yml">Run differential tests</a>{' · '}
      <a href="https://github.com/Malcolmston/go/actions/workflows/original-export-discovery.yml">Discover original npm exports</a>.
    </div>
    <div className="parity-filters gap-filters">
      <label htmlFor="gap-query">Search
        <input id="gap-query" type="search" placeholder="Library, API, or upstream" value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
      <ReleaseMenu id="gap-priority" label="Priority" value={priority} onChange={setPriority}
        options={[{ value: '', label: 'All priorities' }, ...priorityNames.map((name, i) => ({ value: String(i), label: name }))]} />
      <ReleaseMenu id="gap-scope" label="Inventory" value={scope} onChange={setScope}
        options={[
          { value: 'all', label: 'All' }, { value: 'known', label: 'Classified' }, { value: 'unknown', label: 'Not inventoried' },
        ]} />
      <ReleaseMenu id="gap-sort" label="Sort" value={sort} onChange={setSort}
        options={[
          { value: 'priority', label: 'Priority' }, { value: 'missing', label: 'Most missing rows' },
          { value: 'mismatch', label: 'Most mismatches' }, { value: 'name', label: 'Name' },
        ]} />
      <span className="parity-count" role="status">{filtered.length} of {rows.length} libraries</span>
    </div>
    <div className="parity-table-wrap gap-table-wrap">
      <table className="parity-table gap-table">
        <thead><tr><th scope="col">Priority / library</th><th scope="col">Missing</th><th scope="col">Differs</th><th scope="col">Untested</th><th scope="col">Baseline cases</th><th scope="col">Evidence</th></tr></thead>
        <tbody>{filtered.map(r => <tr key={r.library}>
          <td>
            <div className="gap-lib"><span className={'gap-priority gap-priority-'+r.priority}>P{r.priority}</span>
              {r.route ? <Link href={r.route}>{r.library}</Link> : <a href={'https://github.com/'+r.repository}>{r.library}</a>}
            </div>
            <details><summary>Upstream and examples</summary><div className="gap-details">
              <p><b>Original:</b> {r.upstream ?? 'Not specified'}</p>
              <p><a href={'https://github.com/'+r.repository+'/tree/'+r.pin}>Audited Go pin {r.pin.slice(0,12)}</a></p>
              {(['missing','differs','untested'] as const).map(k => r.examples[k].length > 0 &&
                <div key={k}><b>{k === 'missing' ? 'Missing examples' : k === 'differs' ? 'Behavior differences' : 'Untested examples'}</b>
                  <ul>{r.examples[k].map((s,i)=><li key={i}><code>{s}</code></li>)}</ul></div>)}
              {r.discovery && r.discovery.length > 0 && <div><b>Direct original export discovery</b>
                <ul>{r.discovery.map(d => <li key={d.package}>{d.package}@{d.version}: {n(d.names)} reflected names, {n(d.candidates)} without a simple Go name match.</li>)}</ul>
                <p className="muted">Candidates only: names, helpers, aliases and different API shapes require review; this is not a count of confirmed missing APIs.</p>
              </div>}
              {r.current && <p><b>Site-saved report:</b> {n(r.current.match)} / {n(r.current.total)} matched; {n(r.current.mismatch)} mismatches; {n(r.current.deviations)} deviations.<br/>Port: <code>{r.current.module || 'Not recorded'}</code>
                {generatedAt && <><br/>Corpus generated: {generatedAt}</>}</p>}
              {r.current && <Link href={'/parity/'+encodeURIComponent(r.library)}>Full case record →</Link>}
            </div></details>
          </td>
          <td className="gap-number">{n(r.inventory?.missing)}</td>
          <td className="gap-number">{n(r.inventory?.differs)}</td>
          <td className="gap-number">{n(r.inventory?.untested)}</td>
          <td><div>{n(r.reportedMatches)} / {n(r.reportedCases)}</div><small className="muted">{n(r.reportedMismatches)} mismatch · {n(r.reportedDeviations)} deviation</small></td>
          <td>{r.flags.length ? <ul className="gap-flags">{r.flags.map(f=><li key={f}>{flagNames[f] ?? f}</li>)}</ul> : <span className="muted">Classified baseline</span>}</td>
        </tr>)}</tbody>
      </table>
      {!filtered.length && <p className="gap-empty">No libraries match these filters.</p>}
    </div>
  </section>;
}
