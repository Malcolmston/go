'use client';

import { useEffect, useState } from 'react';
import { withBase } from '../../src/basePath';
import { AceCode } from '../../src/components/AceCode';
import { LIBS } from '../../src/data';
import { GO_GIT, repositoryPage } from '../../src/services';
import './project-history.css';

type OpenRef = (ref: string) => string;
type ReleaseProps = {
  id: string;
  refs: { name: string; shortName: string; kind: string; hash: string }[];
  openRef: OpenRef;
};
type Versions = { versions: string[]; latest: string | null };
type PipelineProps = {
  runs: { sha: string; version: string; label: string; dry: boolean; updated: number }[] | undefined;
  hash: string;
  ciLink: string | undefined;
  openRef: OpenRef;
};

export function Releases(props: ReleaseProps) {
  return <ReleaseList key={props.id} {...props} />;
}

function ReleaseList({ id, refs, openRef }: ReleaseProps) {
  const [data, setData] = useState<Versions>();
  const [error, setError] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(withBase('/api/repository?module=' + encodeURIComponent(id)), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw response.status;
        const result: Versions = await response.json();
        if (!controller.signal.aborted) setData(result);
      }).catch(reason => {
        if (!controller.signal.aborted) setError(typeof reason === 'number' ? reason : 503);
      });
    return () => controller.abort();
  }, [id, attempt]);

  const tags = new Map(refs.filter(row => row.kind === 'tag').map(row => [row.shortName, row.name]));
  const command = LIBS.find(lib => lib.id === id)?.tool ? 'go install' : 'go get';
  const selected = expanded ?? data?.latest ?? data?.versions[0];
  return (
    <section className="git-records" aria-label="Releases">
      <header>
        <h2>Releases</h2>
        <a href={withBase(repositoryPage(id))}>Go Repository →</a>
      </header>
      {error === 404 || data?.versions.length === 0 ?
        <p role="status">No module versions published yet. Check Branches &amp; tags for source revisions.</p> :
        error ? <p role="alert">Couldn’t load published versions.{' '}
          <button type="button" onClick={() => { setError(0); setAttempt(n => n + 1); }}>Try again</button>
        </p> : !data ? <p role="status">Loading releases…</p> : <>
          <p>{data.versions.length} published {data.versions.length === 1 ? 'version' : 'versions'} of <code>goported.com/{id}</code></p>
          <ol>
            {data.versions.map((version, index) => {
              const tag = tags.get(version) ?? tags.get(version.replace(/\+incompatible$/, ''));
              const active = version === selected;
              const panel = 'git-install-' + index;
              return (
                <li key={version}>
                  <div className="git-record-row">
                    <h3><i aria-hidden="true" className="fa-solid fa-tag" />{version}</h3>
                    {version === data.latest && <span className="git-record-flag">Latest</span>}
                    <div className="git-record-links">
                      {tag ? <a href={openRef(tag)} aria-label={'Source for ' + version}>Source</a> :
                        <span>No matching tag</span>}
                      <button type="button" className="git-btn" aria-expanded={active} aria-controls={panel}
                        aria-label={'Install ' + version} onClick={() => setExpanded(active ? '' : version)}>
                        Install <i aria-hidden="true" className={'fa-solid fa-chevron-' + (active ? 'up' : 'down')} />
                      </button>
                    </div>
                  </div>
                  <div id={panel} hidden={!active}>
                    {active && <AceCode language="sh" label="Terminal" text={command + ' goported.com/' + id + '@' + version} />}
                  </div>
                </li>
              );
            })}
          </ol>
        </>}
    </section>
  );
}

const timestamp = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function runStatus(label: string) {
  if (label.endsWith('failed')) return 'circle-xmark';
  if (['Published', 'Verified', 'Approved'].includes(label)) return 'circle-check';
  return 'clock';
}

export function Pipelines({ runs, hash, ciLink, openRef }: PipelineProps) {
  const recent = runs?.slice().sort((a, b) => b.updated - a.updated);
  return (
    <section className="git-records" aria-label="CI/CD">
      <header>
        <h2>CI/CD</h2>
        <div className="git-record-links">
          {ciLink && <a href={ciLink}>View configuration</a>}
          <a href={GO_GIT + '/ci'} rel="noopener noreferrer" target="_blank">Open PortCI ↗</a>
        </div>
      </header>
      {!recent ? <p role="status">Run history is unavailable. Check PortCI for the latest activity.</p> :
        !recent.length ? <p role="status">No recent PortCI runs for this repository.{!ciLink &&
          ' Add .goported/ci.yml to configure a pipeline.'}</p> : <>
          <p>Recent runs by last update (UTC).{!recent.some(run => run.sha === hash) &&
            ' No recent runs match this revision.'}{recent.some(run => run.dry) && ' Dry runs do not publish a release.'}</p>
          <ol>
            {recent.map(({ sha, version, label, dry, updated }, index) => {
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
                  </div>
                </li>
              );
            })}
          </ol>
        </>}
    </section>
  );
}
