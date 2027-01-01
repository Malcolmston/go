'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { caseScore, type ParitySummary } from './ParityData';
import { groupByOrigin } from '../libraryOrigins';
import { ReleaseMenu } from './ReleaseMenu';
import { EcosystemIcon } from './EcosystemIcon';
import { ComparisonBar, ParityScore } from './ParityScore';

type UnreportedLibrary = { id: string; name: string; goModule: string };
type Library = ParitySummary | UnreportedLibrary;

export interface ParityProps {
  generatedAt: string;
  rows: ParitySummary[];
  origins?: Record<string, string>;
  unaudited: UnreportedLibrary[];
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

const ecosystemNames: Record<string, string> = {
  node: 'Node.js', python: 'Python', java: 'Java', c: 'C', rust: 'Rust', elixir: 'Elixir', ruby: 'Ruby',
};
const originName = (key: string) => ecosystemNames[key] || key || 'Other';
const sortOptions = [
  { value: 'origin', label: 'By ecosystem' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'parity', label: 'Highest parity' },
  { value: 'lowest', label: 'Lowest parity' },
  { value: 'cases', label: 'Most cases' },
  { value: 'mismatch', label: 'Most mismatches' },
];
const count = (n: number) => n.toLocaleString('en-US');
const byName = (a: Library, b: Library) => a.name.localeCompare(b.name, 'en');

function UnreportedRow({ row, origin }: { row: UnreportedLibrary; origin: string }) {
  return (
    <tr className="comparison-row comparison-unreported">
      <th scope="row">
        <Link href={'/lib/' + encodeURIComponent(row.id)} prefetch={false}>
          {row.name} <span aria-hidden="true">→</span>
        </Link>
        <small>{row.goModule}</small>
      </th>
      <td className="comparison-original"><EcosystemIcon name={origin} /> {origin}</td>
      <td className="comparison-score"><strong>Unscored</strong></td>
      <td className="comparison-counts">No parity report</td>
    </tr>
  );
}

function ComparisonCells({ row, origin }: { row: ParitySummary | ParitySummary['nested'][number]; origin?: string }) {
  const score = caseScore(row);
  const runner = originName(row.upstream.ecosystem);
  return <>
    <td className="comparison-original">
      <span title={runner}><EcosystemIcon name={row.upstream.ecosystem} /></span>
      <code>{row.upstream.raw || 'Unspecified'}</code>
      {origin && origin !== runner && <small>{origin} · tested with {runner}</small>}
    </td>
    <td className="comparison-score"><ComparisonBar report={row} /></td>
    <td className="comparison-counts">
      {score.compared > 0 && <span data-diff={row.mismatch > 0}>{count(row.mismatch)} mismatch{row.mismatch === 1 ? '' : 'es'}</span>}
      <small>{count(score.unscored)} unscored</small>
    </td>
  </>;
}

function ComparisonRow({ row, origin, open, toggle }: {
  row: ParitySummary; origin: string; open: boolean; toggle: () => void;
}) {
  const href = '/parity/' + encodeURIComponent(row.slug);
  return (
    <>
      <tr className="comparison-row">
        <th scope="row">
          <Link href={href} prefetch={false}>{row.name} <span aria-hidden="true">→</span></Link>
          <small title={row.goModule}>{row.goModule.split(/[ @]/)[0]}</small>
          {row.nested.length > 0 && (
            <button type="button" aria-expanded={open} onClick={toggle}>
              {open ? 'hide' : 'show'} {row.nested.length} nested {row.nested.length === 1 ? 'port' : 'ports'}
            </button>
          )}
        </th>
        <ComparisonCells row={row} origin={origin} />
      </tr>
      {open && row.nested.map(child => (
        <tr className="comparison-row comparison-child" key={child.key}>
          <th scope="row">
            <Link href={`${href}#${row.slug}-nested-${child.key}`}>{child.name}</Link>
            <small>Nested in {row.name}</small>
          </th>
          <ComparisonCells row={child} />
        </tr>
      ))}
    </>
  );
}

export function Parity({ generatedAt, rows, origins, unaudited }: ParityProps) {
  const [query, setQuery] = useState('');
  const [eco, setEco] = useState('');
  const [sort, setSort] = useState('origin');
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // A catalog origin can differ from the reference implementation used in a test.
  const originOf = useCallback((lib: Library) => 'id' in lib
    ? origins?.[lib.id] ?? 'Other'
    : origins?.[lib.slug] ?? originName(lib.upstream.ecosystem), [origins]);
  const libraries = useMemo(() => [...rows, ...unaudited], [rows, unaudited]);
  const ecosystems = useMemo(() => groupByOrigin(libraries, originOf), [libraries, originOf]);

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

  const term = query.trim().toLowerCase();
  const matches = (...values: string[]) => values.some(value => value.toLowerCase().includes(term));
  const filtered = libraries.filter(lib => {
    if (eco && originOf(lib) !== eco) return false;
    if ('id' in lib) return !differencesOnly && matches(lib.name, lib.id, lib.goModule);
    return (!differencesOnly || lib.mismatch > 0) && (
      matches(lib.name, lib.slug, lib.upstream.raw, lib.goModule) ||
      lib.nested.some(n => matches(n.name, n.upstream.raw, n.goModule))
    );
  }).sort((a, b) => {
    if (sort === 'origin' || sort === 'name') return byName(a, b);
    // Reports without comparable cases and libraries without reports have no rank.
    if ('id' in a || 'id' in b) return Number('id' in a) - Number('id' in b) || byName(a, b);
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
  const grouped = sort === 'origin' && !eco;
  const groups: [string, Library[]][] = grouped
    ? groupByOrigin(filtered, originOf)
    : [['all', filtered]];
  const nested = totals.runs - rows.length;
  const active = query || eco || differencesOnly || sort !== 'origin';

  return (
    <section className="view active status-page" id="view-parity">
      <header className="portal-page-head">
        <h1>Library parity</h1>
        <div className="status-links">
          <a href="#method">How scoring works</a>
          <Link href="/parity/gaps">API gap audit <span aria-hidden="true">→</span></Link>
        </div>
      </header>

      {rows.length > 0
        ? <ParityScore report={{ total: totals.cases, match: totals.matches, mismatch: totals.mismatches }} />
        : <p className="status-empty">No parity dataset is available in this build. Measured scores will appear once the reports are available.</p>}
      {libraries.length > 0 && (
        <>
          <div className="status-filters" id="libraries">
            <label className="comparison-search">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
              <input type="search" aria-label="Find a library" placeholder="Find a library or package" value={query} onChange={e => {
                setQuery(e.target.value); setExpanded({});
              }} />
            </label>
            <ReleaseMenu label="Ecosystem" hideLabel ecosystem value={eco}
              options={[{ value: '', label: 'All ecosystems' }, ...ecosystems.map(([key, items]) => ({
                value: key, label: key, count: items.length,
              }))]}
              onChange={setEco} />
            <ReleaseMenu label="Sort" hideLabel value={sort} options={sortOptions}
              onChange={setSort} />
          </div>
          <div className="status-results">
            <button type="button" role="switch" className="comparison-switch" aria-checked={differencesOnly}
              onClick={() => setDifferencesOnly(on => !on)}>
              <span aria-hidden="true" />
              Mismatches only
            </button>
            <span role="status">
              {filtered.length !== libraries.length && `${filtered.length} of `}
              {libraries.length} {libraries.length === 1 ? 'library' : 'libraries'}
            </span>
            {active && <button type="button" onClick={() => {
              setQuery(''); setEco(''); setSort('origin'); setExpanded({}); setDifferencesOnly(false);
            }}>Clear filters</button>}
          </div>
          <div role="group" aria-label="Libraries" className="parity-comparisons">
            <table aria-label="Library parity">
              <thead>
                <tr>
                  <th scope="col">Go port</th>
                  <th scope="col">Reference package</th>
                  <th scope="col">Case parity</th>
                  <th scope="col">Differences</th>
                </tr>
              </thead>
              {groups.map(([key, records]) => (
                <tbody key={key}>
                  {grouped && <tr className="comparison-origin">
                    <th scope="rowgroup" colSpan={4}>
                      <h2><EcosystemIcon name={key} />{key} <small>{records.length}</small></h2>
                    </th>
                  </tr>}
                  {records.map(row => {
                    if ('id' in row) return <UnreportedRow key={row.id} row={row} origin={originOf(row)} />;
                    const open = expanded[row.slug] ?? !matches(row.name, row.slug, row.upstream.raw, row.goModule);
                    return <ComparisonRow key={row.slug} row={row} origin={originOf(row)} open={open}
                      toggle={() => setExpanded({ ...expanded, [row.slug]: !open })} />;
                  })}
                </tbody>
              ))}
            </table>
          </div>
          {!filtered.length && <p className="status-empty">No libraries match these filters.</p>}
        </>
      )}

      <section className="status-method" id="method">
        <h2>How every parity score is calculated</h2>
        {rows.length > 0 && <p>
          {generatedAt && <>Snapshot from <time dateTime={generatedAt}>{generatedAt.slice(0, 10)}</time>. </>}
          <strong>{count(totals.cases)}</strong> cases across {count(totals.runs)} harnesses, including {count(nested)} nested package port{nested === 1 ? '' : 's'}.
          {' '}The reports document {count(totals.deviations)} deviations and list {count(totals.symbols)} API symbols.
        </p>}
        <p>Divide matches by the sum of matches and mismatches. The overall score combines these counts across all reports, including nested packages, so every comparable case carries equal weight. Filters only change the table.</p>
        <p>Unscored cases have no match or mismatch in the saved totals. Some reports count deliberate differences as mismatches, while others leave them unscored. Each library report lists its documented deviations. API coverage is tracked separately in the gap audit.</p>
        <h3>The stages of a run</h3>
        <ol>{STAGES.map(([title, body]) => <li key={title}><strong>{title}.</strong> {body}</li>)}</ol>
        <div className="status-links">
          <a href="https://github.com/Malcolmston/go/actions/workflows/live-parity.yml" target="_blank" rel="noopener noreferrer">Live checks on GitHub ↗</a>
          <a href="https://github.com/malcolmston/go/blob/main/parity/HARNESS.md" target="_blank" rel="noopener noreferrer">Harness specification ↗</a>
          {libraries.length > 0 && <a href="#libraries">Back to libraries ↑</a>}
        </div>
      </section>
    </section>
  );
}
