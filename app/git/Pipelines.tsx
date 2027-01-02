'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { planModel, runModel, type PortCIModel } from '../../services/shared/portci-model.mjs';
import { withBase } from '../../src/basePath';
import { GO_GIT } from '../../src/services';
import { PortCIFlow } from './PortCIFlow';
import './project-history.css';

export type PipelineRun = {
  id?: string;
  traced?: boolean;
  error?: string;
  sha: string;
  version: string;
  label: string;
  dry: boolean;
  updated: number;
};
type PipelineProps = {
  id: string;
  hash: string;
  runs?: PipelineRun[];
  config?: { path: string; href: string };
  openRef: (ref: string) => string;
};

const timestamp = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function runStatus(label: string) {
  if (label.endsWith('failed')) return 'circle-xmark';
  if (['Published', 'Verified', 'Approved'].includes(label)) return 'circle-check';
  return 'clock';
}

// Activity is scoped to a commit. Only read its configuration if there's no
// matching run, and keep that plan while browsing history for other revisions.
function usePlan(id: string, hash: string, path?: string) {
  const [plan, setPlan] = useState<PortCIModel | 'invalid' | 'error'>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ repo: id, view: 'file', ref: hash, path });
    Promise.all([
      fetch(withBase('/api/git?' + query), { signal: controller.signal }).then(response => {
        if (!response.ok) throw response.status;
        return response.json();
      }),
      import('./GoPortedPreview'),
    ]).then(([file, { parsePreview }]) => {
      if (controller.signal.aborted) return;
      if (file.hash !== hash) return setPlan('error');
      const preview = typeof file.text === 'string' && parsePreview(path, file.text);
      setPlan(preview && preview.kind === 'ci' ? planModel(preview, id) : 'invalid');
    }).catch(() => {
      if (!controller.signal.aborted) setPlan('error');
    });
    return () => controller.abort();
  }, [id, hash, path, attempt]);
  return { plan, retry: () => { setPlan(undefined); setAttempt(n => n + 1); } };
}

export default function Pipelines({ id, runs, hash, config, openRef }: PipelineProps) {
  const recent = useMemo(() => runs?.slice().sort((a, b) => b.updated - a.updated), [runs]);
  const current = recent?.find(run => run.sha === hash);
  const [selected, setSelected] = useState<PipelineRun>();
  const heading = useRef<HTMLHeadingElement>(null);
  const run = selected ?? current;
  const { plan, retry } = usePlan(id, hash, current ? undefined : config?.path);
  const model = useMemo(() => run ? runModel({ ...run, repo: id }) :
    typeof plan === 'object' ? plan : undefined, [run, id, plan]);

  function inspect(entry?: PipelineRun) {
    setSelected(entry);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <section aria-label="CI/CD" className="git-pipelines">
      <div className="git-records">
        <header>
          <h2 ref={heading} tabIndex={-1}>CI/CD</h2>
          <div className="git-record-links">
            {config && <a href={config.href}>View configuration</a>}
            <a href={GO_GIT + '/ci'} rel="noopener noreferrer" target="_blank">Open PortCI ↗</a>
          </div>
        </header>
        {run ? <p className="git-run-context">
          <span>{run.sha === hash ? 'This revision' : 'Historical run'} · <a href={openRef(run.sha)}>{run.sha.slice(0, 8)}</a></span>
          {run !== current && <button type="button" className="git-btn" onClick={() => inspect()}>
            Back to {run.sha === hash ? 'latest run' : hash.slice(0, 8)}
          </button>}
        </p> : config && (
          plan === 'error' ? <p role="alert">Couldn’t load the pipeline for {hash.slice(0, 8)}.{' '}
            <button type="button" className="git-btn" onClick={retry}>Try again</button></p> :
          plan === 'invalid' ? <p role="status">This configuration can’t be previewed. Open the file to inspect its source.</p> :
          !plan ? <p role="status">Loading pipeline configuration…</p> :
          <p>Pipeline plan · <a href={openRef(hash)}>{hash.slice(0, 8)}</a> · Configured stages for a Git tag</p>
        )}
      </div>
      {model && <PortCIFlow model={model} />}
      <div className="git-records">
        {!recent ? <p role="status">Run history is unavailable. Check PortCI for the latest activity.</p> :
          !recent.length ? <p role="status">No recent PortCI runs for this repository.{!config &&
            ' Add .goported/ci.yml to configure a pipeline.'}</p> : <>
            <h3>Recent runs</h3>
            <p>Sorted by last update (UTC).{!current && ' No recent runs for ' + hash.slice(0, 8) + '.'}
              {recent.some(entry => entry.dry) && ' Dry runs do not publish a release.'}</p>
            <ol aria-label="Recent runs">
              {recent.map((entry, index) => {
                const { sha, version, label, dry, updated } = entry;
                const date = new Date(updated);
                const icon = runStatus(label);
                return (
                  <li key={sha + '-' + updated + '-' + index}>
                    <div className="git-record-row">
                      <strong className={'git-run-state git-state-' + icon}>
                        <i aria-hidden="true" className={'fa-solid fa-' + icon} />{label}
                      </strong>
                      {dry && <span className="git-public">Dry run</span>}
                      {sha === hash && <span className="git-record-flag">This revision</span>}
                      {updated > 0 && Number.isFinite(date.valueOf()) &&
                        <time dateTime={date.toISOString()}>{timestamp.format(date)}</time>}
                    </div>
                    <div className="git-run-source">
                      <code>{version}</code>
                      <a href={openRef(sha)} aria-label={'Browse commit ' + sha}>
                        <i aria-hidden="true" className="fa-solid fa-code-commit" /> {sha.slice(0, 8)}
                      </a>
                      <button type="button" className="git-btn" aria-pressed={run === entry}
                        aria-label={'View run for ' + version + ' at ' + sha.slice(0, 8)} onClick={() => inspect(entry)}>
                        <i className="fa-solid fa-diagram-project" aria-hidden="true" />{run === entry ? 'Viewing' : 'View run'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>}
      </div>
    </section>
  );
}
