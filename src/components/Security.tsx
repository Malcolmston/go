'use client';

import { type ReactNode, useMemo, useState } from 'react';
import Link from 'next/link';
import { StatusMarkdown } from './StatusMarkdown';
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
    return Array.from(seen.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [findings]);

  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('severity');
  const term = query.trim().toLowerCase();
  const shown = findings.filter(f =>
    (severity === 'all' || f.severity === severity) &&
    (library === 'all' || f.library === library) &&
    (status === 'all' || f.status === status) &&
    (!term || [f.port, f.id, f.summary, f.module, f.upstream, ...f.cases].join(' ').toLowerCase().includes(term))
  ).sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    const name = a.port.localeCompare(b.port, 'en');
    return (order === 'library' ? name || rank : rank || name) || a.id.localeCompare(b.id, 'en');
  });
  const filtered = query || severity !== 'all' || status !== 'all' || library !== 'all';

  return (
    <section className="view active status-page" id="view-security">
      <header className="portal-page-head">
        <h1>Security findings</h1>
        <p className="lead">Review security differences found while testing Go ports against their original packages. Check the affected versions against the version you use.</p>
        <div className="status-links">
          <a href="#disclosure">How to read a finding</a>
          <a href="https://github.com/malcolmston/go/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">Report a concern privately ↗</a>
        </div>
      </header>
      {myCve}

      {counts.total > 0 && <>
        <div className="status-metrics">
          <div className="sec-tile"><strong>{counts.total}</strong><span>parity test findings</span></div>
          <div className="sec-tile"><strong>{counts.ports}</strong><span>ports affected</span></div>
          <div className="sec-tile"><strong>{counts.fixed}</strong><span>fixed in the latest release</span></div>
          <div className="sec-tile"><strong>{counts.unfixed}</strong><span>unfixed in the latest release</span></div>
          {counts.unknown > 0 && <div className="sec-tile"><strong>{counts.unknown}</strong><span>status unknown</span></div>}
        </div>
        <p className="status-caption">
          {data.generatedAt && <>Parity snapshot from <time dateTime={data.generatedAt}>{data.generatedAt.slice(0, 10)}</time> · </>}
          {counts.unknown ? 'Unknown means the release version or affected range could not be verified.' : 'Status compares each affected range with the recorded release.'}
        </p>
      </>}

      <div className="status-filters sec-filters">
        <label>Search findings
          <input type="search" placeholder="Summary, package or case ID" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <label>Severity
          <select value={severity} onChange={e => setSeverity(e.target.value as typeof severity)}>
            <option value="all">All severities</option>
            {SEVERITY_ORDER.map(s => <option key={s} value={s}>{s} ({counts.bySeverity[s]})</option>)}
          </select>
        </label>
        <label>Library
          <select value={library} onChange={e => setLibrary(e.target.value)}>
            <option value="all">All libraries</option>
            {libraryOptions.map(([id, n]) => <option key={id} value={id}>{id} ({n})</option>)}
          </select>
        </label>
        <label>Status
          <select value={status} onChange={e => setStatus(e.target.value as typeof status)}>
            <option value="all">All statuses</option>
            <option value="fixed">Fixed ({counts.fixed})</option>
            <option value="unfixed">Unfixed ({counts.unfixed})</option>
            {counts.unknown > 0 && <option value="unknown">Unknown ({counts.unknown})</option>}
          </select>
        </label>
        <label>Sort
          <select value={order} onChange={e => setOrder(e.target.value)}>
            <option value="severity">Severity</option>
            <option value="library">Library A–Z</option>
          </select>
        </label>
      </div>
      <div className="status-results">
        <span role="status">{shown.length} of {counts.total} findings</span>
        {filtered && <button type="button" onClick={() => {
          setQuery(''); setSeverity('all'); setLibrary('all'); setStatus('all');
        }}>Clear filters</button>}
      </div>

      {!shown.length && <p className="status-empty">
        No recorded finding matches this filter. {counts.total ? 'Try another package or clear the filters.' : 'No records are available in this build. Safety cannot be inferred from an empty record.'}
      </p>}
      {shown.map(f => <Finding key={f.manifestPath + '#' + f.id} f={f} />)}

      <section id="disclosure" className="status-method">
        <h2>How to read a finding</h2>
        <p>{data.statusDerivation}</p>
        <p>Each report includes the original note and a separate release check. The note may predate a fix. Scope notes record corrections and withdrawn claims.</p>
        <p>The <a href="https://github.com/malcolmston/go/blob/main/.github/workflows/parity-advisories.yml" target="_blank" rel="noopener noreferrer">advisory workflow</a> creates private drafts from the recorded findings. Publishing a draft is always a manual decision by the maintainer.</p>
      </section>
    </section>
  );
}

function Finding({ f }: { f: SecurityFinding }) {
  const lib = libForDir(f.library);
  const [readNote, setReadNote] = useState(false);
  const resolve = (href: string) => href.startsWith('#') || /^\/(?!\/)/.test(href)
    ? href : resolveManifestHref(href, f.manifestPath);
  return (
    <article className="sec-card">
      <div className="sec-line">
        {lib ? <Link href={'/lib/' + lib.id}>{f.port}</Link> : <strong>{f.port}</strong>}
        <span className="sec-severity" data-severity={f.severity}>{f.severity}</span>
        <span className="sec-pill" data-status={f.status} title={f.statusReason}>
          {f.status === 'fixed' && f.fixedIn ? 'fixed in ' + f.fixedIn : STATUS_LABEL[f.status]}
        </span>
      </div>
      <h2>{f.summary}</h2>
      <div className="sec-versions">
        <span>Affected <code>{f.affectedVersions}</code></span>
        <span>Released <code>{f.releasedVersion ?? 'unknown'}</code></span>
      </div>
      <details className="sec-details" onToggle={e => setReadNote(e.currentTarget.open)}>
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
