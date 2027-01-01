'use client';

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { StatusMarkdown } from './StatusMarkdown';
import { ReleaseMenu } from './ReleaseMenu';
import { LibraryMark } from './LibraryMark';
import { ecosystemOf, groupByOrigin } from '../libraryOrigins';
import { LIBS } from '../data';
import { repoKey } from '../parityLookup';
// Security — the disclosure record for the ports themselves.
//
// Every incident here came out of the parity harness: running the original
// library and the Go port over the same inputs occasionally shows the port is
// less SAFE than the thing it ports. Those findings are written into
// parity/<lib>[/nested/<pkg>]/security.json and turned into PRIVATE DRAFT GitHub
// Security Advisories; publishing a draft is always a human decision. This page
// renders those manifests, generated into api/_data/security.json by
// scripts/build-security-data.ts.
//
// The fixed/unfixed column is DERIVED by that script (affected range vs the
// library's VERSION file) and carries its own derivation sentence per finding —
// this view never asserts a status of its own, and never widens an affected
// range beyond what the manifest states.

export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'low';
export type SecurityStatus = 'fixed' | 'unfixed' | 'unknown';

export interface SecurityFinding {
  id: string;
  library: string;
  nestedPackage: string | null;
  port: string;
  repo: string;
  module: string;
  manifestPath: string;
  severity: SecuritySeverity;
  summary: string;
  affectedVersions: string;
  cases: string[];
  ghsa: string | null;
  description: string;
  scopeNote: string | null;
  upstream: string | null;
  upstreamEcosystem: string | null;
  releasedVersion: string | null;
  status: SecurityStatus;
  fixedIn: string | null;
  statusReason: string;
}

export interface SecurityData {
  generatedAt: string;
  statusDerivation: string;
  counts: {
    total: number;
    bySeverity: Record<string, number>;
    fixed: number;
    unfixed: number;
    unknown: number;
    libraries: number;
  };
  findings: SecurityFinding[];
}

const SEVERITY_ORDER: SecuritySeverity[] = ['critical', 'high', 'medium', 'low'];
const SEVERITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

const STATUS_LABEL: Record<SecurityStatus, string> = {
  fixed: 'fixed',
  unfixed: 'unfixed in the latest release',
  unknown: 'status unknown',
};

// The site slug for a parity directory name. parity/ dirs are repo names
// (socket.io), while the landing's ids are its own slugs (socketio) — the same
// mismatch parityFor() handles, resolved the same way.
function libForDir(dir: string) {
  return LIBS.find((l) => l.id === dir) ?? LIBS.find((l) => repoKey(l) === dir);
}

// Where a manifest-relative link points once it is resolved: the file in this
// monorepo, on the default branch.
const REPO_BLOB_BASE = 'https://github.com/malcolmston/go/blob/main/';

/**
 * Resolve a link written inside a security manifest against that manifest's own
 * directory.
 *
 * Manifest prose is authored next to the harness it documents, so it links the
 * way a file in that directory would: `cases/parse.json`, `../COVERAGE.md`.
 * Rendered on /security those hrefs are relative to the PAGE, so the browser
 * resolves `cases/parse.json` to /security/cases/parse.json — a 404. Rewrite
 * them to the repository file they actually name.
 *
 * `manifestPath` is repo-relative ('parity/express/nested/contenttype/security.json'),
 * so the base directory is everything before its last segment. Returns null when
 * the link cannot be resolved (no manifest path, or `../` climbing out of the
 * repo root), and the caller then renders the text without an anchor rather than
 * emitting a link that goes nowhere.
 */
export function resolveManifestHref(href: string, manifestPath: string): string | null {
  const dir = manifestPath.split('/').slice(0, -1);
  const segments = dir.concat(href.split('/'));
  const out: string[] = [];
  for (const seg of segments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) return null; // climbs above the repo root
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.length > 0 ? REPO_BLOB_BASE + out.join('/') : null;
}

export function Security({ data, myCve }: { data: SecurityData; myCve?: ReactNode }) {
  const findings = data.findings;
  const [feed, setFeed] = useState(false);
  useEffect(() => {
    const sync = () => setFeed(window.location.hash === '#mycve');
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function chooseFeed(publicFeed: boolean) {
    setFeed(publicFeed);
    window.history.replaceState(window.history.state, '', publicFeed ? '#mycve' : window.location.pathname + window.location.search);
  }

  const [severity, setSeverity] = useState<'all' | SecuritySeverity>('all');
  const [library, setLibrary] = useState<'all' | string>('all');
  const [status, setStatus] = useState<'all' | SecurityStatus>('all');

  // Counts come from the data, never from prose: the strip below is arithmetic
  // over exactly the findings this page renders.
  const counts = useMemo(() => {
    const bySeverity: Record<string, number> = {};
    for (const s of SEVERITY_ORDER) bySeverity[s] = findings.filter((f) => f.severity === s).length;
    return {
      total: findings.length,
      bySeverity,
      fixed: findings.filter((f) => f.status === 'fixed').length,
      unfixed: findings.filter((f) => f.status === 'unfixed').length,
      unknown: findings.filter((f) => f.status === 'unknown').length,
      ports: new Set(findings.map((f) => f.port)).size,
    };
  }, [findings]);

  const libraryOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const f of findings) seen.set(f.library, (seen.get(f.library) ?? 0) + 1);
    const options = Array.from(seen, ([value, count]) => {
      const lib = libForDir(value);
      return { value, count, label: lib?.name ?? value, origin: lib && ecosystemOf(lib) };
    });
    return groupByOrigin(options, item => item.origin ?? '').flatMap(([, group]) =>
      group.sort((a, b) => a.label.localeCompare(b.label, 'en')));
  }, [findings]);

  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('severity');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const lib = params.get('library');
    const id = params.get('finding');
    const key = lib === 'socketio' ? 'socket.io' : lib;
    if (key && findings.some(item => item.library === key)) {
      setLibrary(key);
      if (id && findings.some(item => item.library === key && item.id === id)) setQuery(id);
    }
  }, [findings]);
  const term = query.trim().toLowerCase();
  const shown = findings.filter(f =>
    (severity === 'all' || f.severity === severity) &&
    (library === 'all' || f.library === library) &&
    (status === 'all' || f.status === status) &&
    (!term || [f.port, f.library, f.id, f.summary, f.module, f.upstream, ...f.cases].join(' ').toLowerCase().includes(term))
  ).sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    const name = a.port.localeCompare(b.port, 'en');
    return (order === 'library' ? name || rank : rank || name) || a.id.localeCompare(b.id, 'en');
  });
  const filtered = query || severity !== 'all' || status !== 'all' || library !== 'all' || order !== 'severity';

  return (
    <section className="view active status-page" id="view-security">
      <header className="portal-page-head">
        <div className="security-heading">
          <h1>Security findings</h1>
          <a href="https://github.com/malcolmston/go/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">
            <i className="fa-solid fa-lock" aria-hidden="true" /> Report privately ↗
          </a>
        </div>
        <p className="lead">Check your Go module’s version against the affected ranges in the published test reports.</p>
      </header>
      {myCve && (
        <div className="sec-sources" role="group" aria-label="Security source">
          <button type="button" aria-pressed={!feed} aria-controls="port-findings" onClick={() => chooseFeed(false)}>
            <i className="fa-solid fa-code-branch" aria-hidden="true" /> Go ports <span>{counts.total}</span>
          </button>
          <button type="button" aria-pressed={feed} aria-controls="public-catalog" onClick={() => chooseFeed(true)}>
            <i className="fa-solid fa-globe" aria-hidden="true" /> MyCVE <span className="sec-source-label">catalog</span>
          </button>
        </div>
      )}
      {myCve && <div id="public-catalog" hidden={!feed}>{myCve}</div>}
      <div id="port-findings" hidden={!!myCve && feed}>
      {counts.total > 0 && (
        <div className="sec-overview">
          <div className="sec-balance">
            <h2>{counts.total} findings <span>across {counts.ports} {counts.ports === 1 ? 'port' : 'ports'}</span></h2>
            {data.generatedAt && <time dateTime={data.generatedAt}>Snapshot · {data.generatedAt.slice(0, 10)}</time>}
          </div>
          <div className="sec-meter" aria-hidden="true">
            {SEVERITY_ORDER.filter(s => counts.bySeverity[s]).map(s =>
              <span key={s} data-severity={s} style={{ flex: counts.bySeverity[s] }} />)}
          </div>
          <div className="sec-levels" role="group" aria-label="Filter by severity">
            {SEVERITY_ORDER.map(s => (
              <button type="button" key={s} data-severity={s} disabled={!counts.bySeverity[s]}
                aria-pressed={severity === s} onClick={() => setSeverity(severity === s ? 'all' : s)}>
                <span>{s}</span><strong>{counts.bySeverity[s]}</strong>
              </button>
            ))}
          </div>
          <div className="sec-record">
            {!!counts.fixed && <span className="sec-tile"><strong>{counts.fixed}</strong><span>fixed in the latest release</span></span>}
            {!!counts.unfixed && <span className="sec-tile"><strong>{counts.unfixed}</strong><span>unfixed in the latest release</span></span>}
            {!!counts.unknown && <span><i aria-hidden="true" className="fa-solid fa-circle-info" /> Release status is unverified for {counts.unknown === counts.total ? 'all ' : ''}{counts.unknown} {counts.unknown === 1 ? 'finding' : 'findings'}.</span>}
            <a href="#disclosure">How to read a finding</a>
          </div>
        </div>
      )}

      <div className="status-filters sec-filters">
        <label>Search findings
          <input type="search" placeholder="Library, module or case ID" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <ReleaseMenu label="Severity" value={severity} onChange={value => setSeverity(value as typeof severity)}
          options={[
            { value: 'all', label: 'All severities' },
            ...SEVERITY_ORDER.map(value => ({ value, label: value, count: counts.bySeverity[value] })),
          ]} />
        <ReleaseMenu label="Library" value={library} onChange={setLibrary}
          options={[
            { value: 'all', label: 'All libraries' },
            ...libraryOptions,
          ]} />
        <ReleaseMenu label="Status" value={status} onChange={value => setStatus(value as typeof status)}
          options={[
            { value: 'all', label: 'All statuses' },
            { value: 'fixed', label: 'Fixed', count: counts.fixed },
            { value: 'unfixed', label: 'Unfixed', count: counts.unfixed },
            ...(counts.unknown > 0 ? [{ value: 'unknown', label: 'Unknown', count: counts.unknown }] : []),
          ]} />
        <ReleaseMenu label="Sort" value={order} onChange={setOrder}
          options={[{ value: 'severity', label: 'Severity' }, { value: 'library', label: 'Library A–Z' }]} />
      </div>
      <div className="status-results">
        <span role="status">{shown.length} of {counts.total} findings</span>
        {filtered && <button type="button" onClick={() => {
          setQuery(''); setSeverity('all'); setLibrary('all'); setStatus('all'); setOrder('severity');
        }}>Clear filters</button>}
      </div>

      {!shown.length && <p className="status-empty">
        No recorded finding matches this filter. {counts.total ? 'Try another package or clear the filters.' : 'No records are available in this build. Safety cannot be inferred from an empty record.'}
      </p>}
      {shown.map(f => <Finding key={f.manifestPath + '#' + f.id + (f.id === query ? '-focused' : '')} f={f} focused={f.id === query && library === f.library} />)}

      </div>
      <section id="disclosure" className="status-method">
        <h2>How to read a finding</h2>
        <p>{data.statusDerivation}</p>
        <p>Each report includes the original note and a separate release check. The note may predate a fix. Scope notes record corrections and withdrawn claims.</p>
        <p>The <a href="https://github.com/malcolmston/go/blob/main/.github/workflows/parity-advisories.yml" target="_blank" rel="noopener noreferrer">advisory workflow</a> creates private drafts from the recorded findings. Publishing a draft is always a manual decision by the maintainer.</p>
      </section>
    </section>
  );
}

function Finding({ f, focused }: { f: SecurityFinding; focused: boolean }) {
  const lib = libForDir(f.library);
  const [readNote, setReadNote] = useState(focused);
  const resolve = (href: string) => href.startsWith('#') || /^\/(?!\/)/.test(href)
    ? href : resolveManifestHref(href, f.manifestPath);
  return (
    <article className="sec-card">
      <div className="sec-line">
        {lib ? <Link href={'/lib/' + lib.id}><LibraryMark id={lib.id} origin={ecosystemOf(lib)} />{f.port}</Link> : <strong>{f.port}</strong>}
        <span className="sec-severity" data-severity={f.severity}>{f.severity}</span>
        <span className="sec-pill" data-status={f.status} title={f.statusReason}>
          {f.status === 'fixed' && f.fixedIn ? 'fixed in ' + f.fixedIn : STATUS_LABEL[f.status]}
        </span>
      </div>
      <h2>{f.summary}</h2>
      <div className="sec-versions">
        <span>Affected <code>{f.affectedVersions}</code></span>
        {f.releasedVersion && <span>Released <code>{f.releasedVersion}</code></span>}
      </div>
      <details className="sec-details" open={readNote} onToggle={e => setReadNote(e.currentTarget.open)}>
        <summary>Evidence and release status{f.scopeNote && ' · includes scope note'}</summary>
        <p>{f.statusReason}</p>
        {f.nestedPackage && <p>This package lives inside {f.library} and has its own upstream comparison.</p>}
        <dl>
          <dt>Finding ID</dt><dd>{f.id}</dd>
          <dt>Go module</dt><dd>{f.module}</dd>
          {f.upstream && <><dt>Original package</dt><dd>{f.upstreamEcosystem} <code>{f.upstream}</code></dd></>}
          <dt>Parity cases</dt><dd>{f.cases.join(', ') || 'See the finding note.'}</dd>
          <dt>Manifest</dt><dd><a href={REPO_BLOB_BASE + f.manifestPath} target="_blank" rel="noopener noreferrer">{f.manifestPath}</a></dd>
        </dl>
        {f.scopeNote && <><h3>Scope note</h3><StatusMarkdown text={f.scopeNote} resolve={resolve} /></>}
        {readNote && f.description && <><h3>Original finding note</h3><StatusMarkdown text={f.description} resolve={resolve} /></>}
      </details>
    </article>
  );
}
