'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { caseScore, type ParitySummary } from './ParityData';
import { ReleaseMenu } from './ReleaseMenu';
import '../../app/parity-score.css';

export interface ParityProps {
  generatedAt: string;
  rows: ParitySummary[];
  unaudited: { id: string; name: string }[];
}

const STAGES = [
  ['Install the pinned upstream oracle', 'The test harness installs the exact published version listed in the case files. Its responses provide the expected results.'],
  ['Start the upstream runner', 'A small program calls the original package in its own runtime and returns one JSON response per input.'],
  ['Start the Go runner', 'A second program calls the Go port and uses the same response format.'],
  ['Run the same cases', 'Both programs receive the same inputs in order, with a time limit for each case.'],
  ['Compare results', 'The harness compares success or failure first, then checks the returned values. Equivalent JSON numbers such as 1 and 1.0 agree.'],
  ['Record differences', 'Each mismatch has a case ID. Intentional differences are documented as deviations.'],
  ['Write parity.json and COVERAGE.md', 'The first file records the results. The second lists the API symbols and marks any that lack a test.'],
];

const PAGE_SIZE = 20;
const sortOptions = [
  { value: 'name', label: 'Name A–Z' },
  { value: 'parity', label: 'Highest parity' },
  { value: 'lowest', label: 'Lowest parity' },
  { value: 'cases', label: 'Most cases' },
  { value: 'mismatch', label: 'Most mismatches' },
];
const count = (n: number) => n.toLocaleString('en-US');
const byName = (a: ParitySummary, b: ParitySummary) => a.name.localeCompare(b.name, 'en');

export function Parity({ generatedAt, rows, unaudited }: ParityProps) {
  const [query, setQuery] = useState('');
  const [eco, setEco] = useState('');
  const [sort, setSort] = useState('name');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const ecosystems = Array.from(new Set(rows.map(r => r.upstream.ecosystem).filter(Boolean))).sort();

  const totals = useMemo(() => {
    const runs = rows.flatMap(r => [r, ...r.nested]);
    const scored = runs.filter(r => caseScore(r).compared > 0);
    return {
      runs: runs.length,
      cases: runs.reduce((n, r) => n + r.total, 0),
      matches: scored.reduce((n, r) => n + r.match, 0),
      mismatches: scored.reduce((n, r) => n + r.mismatch, 0),
      deviations: runs.reduce((n, r) => n + r.deviations, 0),
      symbols: runs.reduce((n, r) => n + r.symbolCount, 0),
    };
  }, [rows]);

  const score = caseScore({ total: totals.cases, match: totals.matches, mismatch: totals.mismatches });
  const term = query.trim().toLowerCase();
  const matches = (...values: string[]) => values.some(value => value.toLowerCase().includes(term));
  const filtered = rows.filter(r => (!eco || r.upstream.ecosystem === eco) && (
    matches(r.name, r.slug, r.upstream.raw, r.goModule) ||
    r.nested.some(n => matches(n.name, n.upstream.raw, n.goModule))
  )).sort((a, b) => {
    switch (sort) {
      case 'parity':
      case 'lowest': {
        const left = caseScore(a);
        const right = caseScore(b);
        if (!left.compared || !right.compared) return right.compared - left.compared || byName(a, b);
        return (sort === 'parity' ? right.value - left.value : left.value - right.value) || byName(a, b);
      }
      case 'cases': return b.total - a.total || byName(a, b);
      case 'mismatch': return b.mismatch - a.mismatch || byName(a, b);
      default: return byName(a, b);
    }
  });
  const visible = filtered.slice(0, limit);
  const nested = totals.runs - rows.length;

  return (
    <section className="view active status-page" id="view-parity">
      <header className="portal-page-head">
        <h1>Library parity</h1>
        <p className="lead">Compare each Go port with the original package on the same test cases. Open a library to inspect its results and see where the implementations differ.</p>
        <div className="status-links">
          <Link href="/parity/gaps">Explore the ranked API gap audit <span aria-hidden="true">→</span></Link>
          <a href="#method">How scoring works</a>
          <a href="https://github.com/Malcolmston/go/actions/workflows/live-parity.yml" target="_blank" rel="noopener noreferrer">Live checks on GitHub ↗</a>
        </div>
      </header>

      {!rows.length ? <p className="status-empty">No parity dataset is available in this build. Measured scores will appear once the reports are available.</p> : (
        <>
          <section className="parity-overall" aria-label="Original vs Go">
            <strong>{score.label}</strong>
            <div>
              <h2>Original vs Go</h2>
              {score.compared > 0 ? (
                <p>{count(totals.matches)} of {count(score.compared)} comparable cases matched across all reports.</p>
              ) : <p>No comparable cases were recorded.</p>}
              <p>{count(score.unscored)} unscored. The score measures tested behavior. API coverage is tracked separately.</p>
            </div>
          </section>
          <div className="status-metrics">
            {[
              [rows.length, 'libraries measured'], [totals.cases, 'test cases'], [totals.matches, 'matches'],
              [totals.mismatches, 'mismatches'], [totals.deviations, 'deviations'], [totals.symbols, 'API symbols'],
            ].map(([value, label]) => <div key={label}><strong>{count(Number(value))}</strong><span>{label}</span></div>)}
          </div>
          <p className="status-caption">
            {generatedAt && <>Snapshot from <time dateTime={generatedAt}>{generatedAt.slice(0, 10)}</time> · </>}
            {count(totals.runs)} harnesses, including {count(nested)} nested package port{nested === 1 ? '' : 's'}.
          </p>
          <div className="status-filters" id="libraries">
            <label>Find a library
              <input type="search" placeholder="Name, package or Go module" value={query} onChange={e => {
                setQuery(e.target.value); setExpanded({}); setLimit(PAGE_SIZE);
              }} />
            </label>
            <ReleaseMenu label="Ecosystem" ecosystem value={eco}
              options={[{ value: '', label: 'All ecosystems' }, ...ecosystems.map(x => ({ value: x, label: x }))]}
              onChange={value => { setEco(value); setLimit(PAGE_SIZE); }} />
            <ReleaseMenu label="Sort" value={sort} options={sortOptions}
              onChange={value => { setSort(value); setLimit(PAGE_SIZE); }} />
          </div>
          <div className="status-results">
            <span role="status">{visible.length} of {filtered.length} libraries</span>
            {(query || eco || sort !== 'name') && <button type="button" onClick={() => {
              setQuery(''); setEco(''); setSort('name'); setExpanded({}); setLimit(PAGE_SIZE);
            }}>Clear filters</button>}
          </div>
          <div role="group" aria-label="Measured libraries" className="status-table">
            <table aria-label="Library parity">
              <thead>
                <tr>
                  <th scope="col">Library</th><th scope="col">Original package</th>
                  <th scope="col">Parity</th><th scope="col">Cases</th>
                  <th scope="col">Mismatches</th><th scope="col">Deviations</th><th scope="col">Symbols</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(r => {
                  const rowScore = caseScore(r);
                  const open = expanded[r.slug] ?? !matches(r.name, r.slug, r.upstream.raw, r.goModule);
                  const href = '/parity/' + encodeURIComponent(r.slug);
                  return (
                    <Fragment key={r.slug}>
                      <tr className="status-library">
                        <th scope="row">
                          <Link href={href} prefetch={false}>{r.name}</Link>
                          <small>{r.goModule}</small>
                          {r.nested.length > 0 && (
                            <button type="button" aria-expanded={open} onClick={() => setExpanded({ ...expanded, [r.slug]: !open })}>
                              {open ? 'hide' : 'show'} {r.nested.length} nested {r.nested.length === 1 ? 'port' : 'ports'}
                            </button>
                          )}
                        </th>
                        <td className="status-package"><code>{r.upstream.raw || '—'}</code><small>{r.upstream.ecosystem}</small></td>
                        <td className="status-score">
                          <strong>{rowScore.label}</strong>
                          {rowScore.compared > 0 && <small>{count(r.match)} / {count(rowScore.compared)} matched</small>}
                          {rowScore.unscored > 0 && <small>{count(rowScore.unscored)} unscored</small>}
                        </td>
                        <td data-label="Cases">{count(r.total)}</td>
                        <td data-label="Mismatches">{count(r.mismatch)}</td>
                        <td data-label="Deviations">{count(r.deviations)}</td>
                        <td data-label="Symbols">{count(r.symbolCount)}</td>
                      </tr>
                      {open && r.nested.length > 0 && (
                        <tr className="status-nested">
                          <td colSpan={7}>
                            {r.nested.map(n => {
                              const childScore = caseScore(n);
                              return <div key={n.key}>
                                <Link href={`${href}#${r.slug}-nested-${n.key}`}>{n.name}</Link>
                                <span>ports {n.upstream.raw || 'an upstream package'}</span>
                                <strong>{childScore.label}</strong>
                                <span>{childScore.compared > 0 && <>{count(n.match)} / {count(childScore.compared)} matched · </>}
                                  {count(childScore.unscored)} unscored · {count(n.symbolCount)} symbols</span>
                              </div>;
                            })}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!visible.length && <p className="status-empty">No libraries match these filters.</p>}
          {visible.length < filtered.length && (
            <div className="status-more">
              <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>Show {Math.min(filtered.length - limit, PAGE_SIZE)} more</button>
              {filtered.length - limit > PAGE_SIZE && <button type="button" onClick={() => setLimit(filtered.length)}>Show all {filtered.length}</button>}
            </div>
          )}
          {unaudited.length > 0 && (
            <p className="status-caption">
              {unaudited.length} librar{unaudited.length === 1 ? 'y has' : 'ies have'} no harness yet.{' '}
              {unaudited.map((u, i) => <Fragment key={u.id}>{i > 0 && ', '}<Link href={'/lib/' + encodeURIComponent(u.id)}>{u.name}</Link></Fragment>)}
            </p>
          )}
        </>
      )}

      <section className="status-method" id="method">
        <h2>How every parity score is calculated</h2>
        <p>Divide matches by the sum of matches and mismatches. The overall score combines these counts across all reports, including nested packages, so every comparable case carries equal weight. Filters only change the table.</p>
        <p>Unscored cases have no match or mismatch in the saved totals. Some reports count deliberate differences as mismatches, while others leave them unscored. The deviations column records both kinds.</p>
        <h3>The stages of a run</h3>
        <ol>{STAGES.map(([title, body]) => <li key={title}><strong>{title}.</strong> {body}</li>)}</ol>
        <div className="status-links">
          <a href="https://github.com/malcolmston/go/blob/main/parity/HARNESS.md" target="_blank" rel="noopener noreferrer">Harness specification ↗</a>
          {rows.length > 0 && <a href="#libraries">Back to libraries ↑</a>}
        </div>
      </section>
    </section>
  );
}
