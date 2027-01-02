'use client';

import { useMemo, useState } from 'react';
import { parseDocument } from 'yaml';
import { AceCode } from '../../src/components/AceCode';
import { ComparisonBar, ParityScore } from '../../src/components/ParityScore';
import { withBase } from '../../src/basePath';
import { gitPage, GO_GIT } from '../../src/services';
import { planModel } from '../../services/shared/portci-model.mjs';
import { PortCIFlow } from './PortCIFlow';
import './goported-preview.css';

type Row = Record<string, unknown>;
type Counts = { total: number; match: number; mismatch: number };
type Stage = { id: string; timeout: number; steps: string[] };
type Preview =
  | { kind: 'ci'; name: string; go: string; stages: Stage[] }
  | { kind: 'snapshot'; row: Row; before: string; after: string }
  | { kind: 'report'; row: Row; counts: Counts; groups: [string, Counts][]; rows: Row[] }
  | { kind: 'cases'; title: string; rows: Row[]; note: string }
  | { kind: 'config'; title: string; row: Row };

const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string' ? v : '';
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isCase = (v: unknown): v is Row => isRow(v) && !!str(v.id);
const steps = new Map<string, string>([
  ['git.checkout', 'Check out the tagged source and verify its ancestry.'],
  ['go.verify', 'Verify module dependencies.'], ['go.build', 'Build the module.'],
  ['go.test', 'Run the test suite.'], ['go.race', 'Run tests with the race detector.'],
  ['go.vet', 'Check the Go source with vet.'], ['go.stage', 'Stage the release and verify its checksums.'],
  ['approval.owner', 'Wait for the owner to approve the staged release.'],
  ['r2.publish', 'Publish the approved artifacts to R2.'],
  ['registry.verify', 'Check the published files through the Go repository.'],
]);
// Commands shown here are the fixed Go checks in the PortCI runner. The
// preview never evaluates a command, resolves a tag or requests a release.
const commands = new Map([
  ['go.verify', 'go mod verify'], ['go.build', 'go build -o /dev/null ./...'],
  ['go.test', 'go test -count=1 ./...'], ['go.race', 'go test -count=1 -race ./...'], ['go.vet', 'go vet ./...'],
]);

function pipeline(value: unknown): Preview | null {
  if (!isRow(value) || value.api !== 'goported/v1' || !/^[A-Za-z][A-Za-z0-9 ._-]{0,79}$/.test(str(value.name)) ||
      !/^1\.[1-9]\d{1,2}\.(0|[1-9]\d{0,3})$/.test(str(value.go)) ||
      !Array.isArray(value.triggers) || value.triggers.length !== 1 || value.triggers[0] !== 'tag' ||
      !Array.isArray(value.stages) || !value.stages.length || value.stages.length > 12) return null;
  if (Object.keys(value).some(key => !['api', 'name', 'go', 'triggers', 'stages'].includes(key))) return null;
  const stages: Stage[] = [];
  const names = new Set(['verifier']);
  for (const stage of value.stages) {
    if (!isRow(stage) || !/^[a-z][a-z0-9-]{0,31}$/.test(str(stage.id)) ||
        names.has(str(stage.id)) || !Array.isArray(stage.steps) || !stage.steps.length ||
        !stage.steps.every(step => steps.has(step)) || new Set(stage.steps).size !== stage.steps.length) return null;
    if (Object.keys(stage).some(key => !['id', 'steps', 'timeout'].includes(key))) return null;
    const timeout = stage.timeout === undefined ? (stage.steps.includes('approval.owner') ? 15 : 25) : stage.timeout;
    if (!count(timeout) || timeout < 1 || timeout > 60) return null;
    names.add(str(stage.id));
    stages.push({ id: str(stage.id), timeout, steps: stage.steps });
  }
  // The PortCI v1 grammar allows check-only pipelines. Staging requires
  // a complete check job and the final owner-approved publish stage.
  const order = ['go.verify', 'go.build', 'go.test'];
  let verified = false;
  for (const [i, stage] of stages.entries()) {
    const [checkout, ...checks] = stage.steps;
    if (checkout !== 'git.checkout' || !checks.length) return null;
    if (checks.join() === 'go.stage') {
      if (!verified || i !== stages.length - 2 ||
          stages[i + 1].steps.join() !== 'approval.owner,r2.publish,registry.verify') return null;
      break;
    }
    if (!checks.every(step => commands.has(step))) return null;
    const essentials = checks.filter(step => order.includes(step));
    if (essentials.join() !== order.filter(step => checks.includes(step)).join()) return null;
    if (essentials.length === order.length) verified = true;
  }
  return { kind: 'ci', name: str(value.name), go: str(value.go), stages };
}

function counts(row: Row): Counts | null {
  const { match, mismatch } = row;
  const total = row.total ?? row.cases;
  return count(total) && count(match) && count(mismatch) && match + mismatch <= total
    ? { total, match, mismatch } : null;
}

function percentage(value: unknown) {
  const raw = str(value).trim();
  if (['—', '-', 'N/A'].includes(raw)) return 'Unscored';
  return /^\d{1,3}(\.\d+)?%$/.test(raw) && Number(raw.slice(0, -1)) <= 100 ? raw : '';
}

function report(row: Row): Preview | null {
  const before = percentage(row.parityBefore), after = percentage(row.parityAfter);
  if (str(row.repo) && before && after) return { kind: 'snapshot', row, before, after };
  const summary = counts(row);
  if (!summary) return null;
  const groups: [string, Counts][] = [];
  if (isRow(row.groups)) {
    if (Object.keys(row.groups).length > 256) return null;
    for (const [name, data] of Object.entries(row.groups)) {
      const group = isRow(data) && counts(data);
      if (group) groups.push([name, group]);
    }
  }
  const results = row.caseResults ?? row.cases;
  const rows = Array.isArray(results) ? results.filter(isCase) : [];
  return { kind: 'report', row, counts: summary, groups, rows };
}

// Avoid building deeply nested or unbounded DOM trees from repository files.
function bounded(value: unknown, depth = 0): boolean {
  if (depth > 32) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  return !value || typeof value !== 'object' || Object.values(value).every(child => bounded(child, depth + 1));
}

export function parsePreview(path: string, text: string): Preview | null {
  const config = /(^|\/)\.goported\/.+\.(json|ya?ml)$|\.goported$/.test(path);
  const ci = /(^|\/)\.goported\/ci\.ya?ml$/.test(path);
  const parity = /(^|\/)parity\.json$/.test(path);
  const cases = /(^|\/)(cases|upstream|results|cases\/[^/]+)\.json$/.test(path);
  if (!(config || parity || cases) || !text || text.length > 262144) return null;
  const yaml = !path.endsWith('.json');
  if (new TextEncoder().encode(text).length > (yaml ? 65536 : 262144)) return null;
  try {
    let value: unknown;
    if (yaml) {
      const document = parseDocument(text, { version: '1.2', schema: 'core', resolveKnownTags: false, stringKeys: true });
      if (document.errors.length || document.warnings.length) return null;
      value = document.toJS({ maxAliasCount: 0 });
    } else value = JSON.parse(text);
    if (!bounded(value)) return null;
    if (ci || (config && isRow(value) && value.api === 'goported/v1' && 'stages' in value)) return pipeline(value);
    if (parity) return isRow(value) ? report(value) : null;
    if (cases) {
      const row = isRow(value) ? value : {};
      const rows = Array.isArray(value) ? value : row.cases ?? row.caseResults;
      if (!Array.isArray(rows) || !rows.length || !rows.every(isCase)) return null;
      const title = path.endsWith('upstream.json') ? 'Upstream results' : 'Parity cases';
      return { kind: 'cases', title, rows, note: [str(row.group), str(row.upstream), str(row.note)].filter(Boolean).join(' · ') };
    }
    const title = path.split('/').at(-1) || path;
    if (!isRow(value) || !Object.keys(value).length || Object.keys(value).length > 128) return null;
    return { kind: 'config', title, row: value };
  } catch { return null; }
}

function Pipeline({ preview, repo, revision }: {
  preview: Extract<Preview, { kind: 'ci' }>; repo?: string; revision?: string;
}) {
  const model = useMemo(() => planModel(preview, repo), [preview, repo]);
  const checks = preview.stages.flatMap(stage => {
    const lines = stage.steps.flatMap(step => commands.get(step) ?? []);
    return lines.length ? ['# ' + stage.id, ...lines] : [];
  });
  const runsLink = repo ? withBase(gitPage(repo) + '?view=pipelines' + (revision ? '&ref=' + encodeURIComponent(revision) : '')) : GO_GIT + '/ci';
  const used = new Set(preview.stages.flatMap(stage => stage.steps));
  return <>
    <header><div><small>PortCI · goported/v1</small><h2>{preview.name}</h2></div>
      <a href={runsLink}>View runs →</a></header>
    <p>Triggered by a Git tag · Go {preview.go} · {preview.stages.length} {preview.stages.length === 1 ? 'stage' : 'stages'}</p>
    <PortCIFlow model={model} />
    {!!checks.length && <AceCode language="sh" label="Go checks" text={checks.join('\n')} />}
    <details>
      <summary>Step reference</summary>
      <dl className="gp-step-reference">{Array.from(used, step => <div key={step}>
        <dt><code>{step}</code></dt><dd>{steps.get(step)}</dd>
      </div>)}</dl>
    </details>
  </>;
}

function Snapshot({ preview }: { preview: Extract<Preview, { kind: 'snapshot' }> }) {
  const { row, before, after } = preview;
  return <>
    <small>Repository snapshot {str(row.asOf) && '· ' + str(row.asOf)}</small>
    <h2>{str(row.repo)} parity</h2>
    {str(row.upstream) && <p>Compared with <code>{str(row.upstream)}</code></p>}
    <dl className="gp-summary">
      <div><dt>Before</dt><dd>{before}</dd></div>
      <div><dt>After</dt><dd>{after}</dd></div>
      {count(row.upstreamCasesSynced) && <div><dt>Upstream cases synced</dt><dd>{row.upstreamCasesSynced}</dd></div>}
      {count(row.gapsClosed) && count(row.gapsFound) && <div><dt>Gaps closed</dt><dd>{row.gapsClosed} of {row.gapsFound}</dd></div>}
    </dl>
    <p>This snapshot reflects the upstream cases available when the report was saved.</p>
    {str(row.notes) && <details><summary>Report notes</summary><p>{str(row.notes)}</p></details>}
  </>;
}

const fields = new Map([
  ['input', 'Input'], ['args', 'Arguments'], ['values', 'Values'], ['expected', 'Expected output'],
  ['expect', 'Expected output'], ['result', 'Result'], ['actual', 'Actual output'], ['output', 'Output'], ['error', 'Error'],
]);

function CaseDetail({ row }: { row: Row }) {
  const methods = [str(row.upstreamFn), str(row.goFn)].filter(Boolean);
  const data = Object.entries(row).filter(([key]) => fields.has(key));
  return <div className="gp-case-detail">
    {!!methods.length && <p>{methods.join(' → ')}</p>}
    {str(row.note) && <p>{str(row.note)}</p>}
    {str(row.deviation) && <p>{str(row.deviation)}</p>}
    {data.map(([key, value]) => <AceCode key={key} label={fields.get(key) ?? key}
      text={JSON.stringify(value, null, 2)} language="json" />)}
    {!data.length && <p>This case has no recorded inputs or outputs in this file.</p>}
  </div>;
}

function Cases({ rows }: { rows: Row[] }) {
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(-1);
  const [exceptions, setExceptions] = useState(false);
  const q = term.trim().toLowerCase();
  const different = rows.filter(row => !!str(row.status) && row.status !== 'match');
  const candidates = exceptions ? different : rows;
  const filtered = q ? candidates.filter(row =>
    [row.id, row.group, row.fn, row.goFn, row.upstreamFn, row.op, row.status].some(v => str(v).toLowerCase().includes(q))) : candidates;
  const start = page * 15;
  return <div className="gp-cases">
    <header>
      <input type="search" aria-label="Filter cases" placeholder="Case, function or status" value={term}
        onChange={event => { setTerm(event.target.value); setPage(0); setOpen(-1); }} />
      {!!different.length && different.length < rows.length &&
        <button type="button" className="git-btn" aria-pressed={exceptions}
          onClick={() => { setExceptions(!exceptions); setPage(0); setOpen(-1); }}>
          {exceptions ? 'Show all cases' : 'Differences (' + different.length + ')'}
        </button>}
      <small role="status">{filtered.length} of {rows.length} cases</small>
    </header>
    {filtered.slice(start, start + 15).map((row, index) => {
      const expanded = open === index;
      const subtitle = [str(row.group), str(row.fn) || str(row.op)].filter(Boolean).join(' · ');
      return <div key={index} className="gp-case">
        <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? -1 : index)}>
          <i className={'fa-solid fa-chevron-' + (expanded ? 'down' : 'right')} aria-hidden="true" />
          <code>{str(row.id)}</code>
          {subtitle && <small>{subtitle}</small>}
          {str(row.status) && <b data-status={str(row.status)}>{str(row.status)}</b>}
        </button>
        {expanded && <CaseDetail row={row} />}
      </div>;
    })}
    {filtered.length > 15 && <div className="gp-case-pages">
      <button className="git-btn" disabled={!page} type="button" onClick={() => { setPage(page - 1); setOpen(-1); }}>Previous</button>
      <span>{start + 1}–{Math.min(start + 15, filtered.length)}</span>
      <button className="git-btn" type="button" disabled={start + 15 >= filtered.length} onClick={() => { setPage(page + 1); setOpen(-1); }}>Next</button>
    </div>}
  </div>;
}

function Report({ preview }: { preview: Extract<Preview, { kind: 'report' }> }) {
  const { row, groups, rows } = preview;
  const failures = Array.isArray(row.failingCases) ? row.failingCases.map(str).filter(Boolean) : [];
  return <>
    <h2>{str(row.library) || 'Go'} parity report</h2>
    <p>{[str(row.upstream), str(row.goModule)].filter(Boolean).join(' → ')}</p>
    <ParityScore report={preview.counts} />
    {count(row.deviations) && <p>Documented deviations · {row.deviations}</p>}
    {!!failures.length && <details><summary>Failing cases ({failures.length})</summary><p>{failures.join(', ')}</p></details>}
    {!!groups.length && <details><summary>Results by group ({groups.length})</summary>
      <dl className="gp-groups">{groups.map(([name, group]) =>
        <div key={name}><dt>{name}</dt><dd><ComparisonBar report={group} /></dd></div>)}</dl>
    </details>}
    {str(row.generatedBy) && <AceCode language="sh" label="Recorded command" text={str(row.generatedBy)} />}
    {!!rows.length && <Cases rows={rows} />}
  </>;
}

export function GoPortedPreview({ preview, repo, revision }: { preview: Preview; repo?: string; revision?: string }) {
  return <section className="gp-file-preview sentry-block" aria-label="File preview">
    {preview.kind === 'ci' ? <Pipeline preview={preview} repo={repo} revision={revision} /> :
      preview.kind === 'snapshot' ? <Snapshot preview={preview} /> :
      preview.kind === 'report' ? <Report preview={preview} /> :
      preview.kind === 'cases' ? <><h2>{preview.title}</h2>{preview.note && <p>{preview.note}</p>}<Cases rows={preview.rows} /></> :
      <><h2>{preview.title}</h2>
        <dl className="gp-config">{Object.entries(preview.row).map(([key, value]) =>
          <div key={key}><dt>{key}</dt><dd>{typeof value === 'object' && value !== null
            ? <pre>{JSON.stringify(value, null, 2)}</pre> : String(value)}</dd></div>)}</dl>
      </>}
  </section>;
}
