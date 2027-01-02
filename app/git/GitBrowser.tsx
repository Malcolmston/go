'use client';

import Link from 'next/link';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LIBS } from '../../src/data';
import { withBase } from '../../src/basePath';
import { GO_GIT, gitPage, gitSource, repositoryPage } from '../../src/services';
import { groupByOrigin } from '../../src/libraryOrigins';
import { EcosystemIcon, ecosystemOf } from '../../src/components/EcosystemIcon';
import { LibraryMark } from '../../src/components/LibraryMark';
import { ReleaseMenu } from '../../src/components/ReleaseMenu';
import { Releases } from './ProjectHistory';
import type { PipelineRun } from './Pipelines';
import { ActionPanel, Contribute, Star, useStars, type Panel } from './ProjectActions';
import { isReview, Reviews, useReviewCounts } from './Reviews';
import { Contributors, type Activity } from './Contributors';
import { ForkChanges, useLocalFork } from './LocalFork';
import '../status-pages.css';
import './git.css';
import './project.css';

const libraries = new Map(LIBS.map(lib => [lib.id, lib]));
const ecosystems = [
  { label: 'All ecosystems', value: '', count: LIBS.length },
  ...groupByOrigin(LIBS, ecosystemOf).map(([name, group]) => ({ value: name, label: name, count: group.length })),
];
const FileViewer = lazy(() => import('./FileViewer'));
const Pipelines = lazy(() => import('./Pipelines'));
const tabs = [
  ['tree', 'Files', 'folder-open'], ['readme', 'README', 'book-open'],
  ['issues', 'Issues', 'circle-dot'], ['pulls', 'Pull requests', 'code-pull-request'],
  ['stacks', 'Stacked merges', 'layer-group'], ['commits', 'Commits', 'code-commit'], ['refs', 'Branches & tags', 'code-branch'],
  ['releases', 'Releases', 'tags'], ['pipelines', 'CI/CD', 'diagram-project'],
  ['contributors', 'Contributors', 'users'], ['contribute', 'Contribute', 'hand-holding-heart'],
] as const;

type View = typeof tabs[number][0] | 'file' | 'changes';
type Page = { number?: string; fork?: string; view?: View; ref?: string; path?: string; cursor?: string; offset?: string };
type GitResult = {
  hash: string;
  activity?: Activity;
  runs?: PipelineRun[];
  run?: { sha: string; version: string; label: string; dry: boolean };
  ref: string;
  refs: { name: string; shortName: string; kind: string; hash: string }[];
  entries?: { name: string; type: 'tree' | 'file' | 'other'; size?: number }[];
  text?: string | null;
  commits?: { hash: string; message: string; author: string; date: string }[];
  cursor?: string;
  hasMore?: boolean;
};

function query(page: Page) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(page)) {
    if (value && !(key === 'view' && value === 'tree') && !(key === 'ref' && value === 'HEAD')) params.set(key, value);
  }
  return params.toString();
}

function readPage(hash: string) {
  const [prefix, search] = hash.split('?');
  const id = prefix.startsWith('#repo-') ? prefix.slice(6) : '';
  const params = new URLSearchParams(search);
  const view = params.get('view');
  const number = params.get('number');
  const page: Page = {
    number: (view === 'issues' || view === 'pulls') && number && /^[1-9]\d{0,8}$/.test(number) ? number : undefined,
    fork: !isReview(view) && params.get('fork') === '1' ? '1' : '',
    view: view === 'file' || view === 'changes' ? view : tabs.find(([key]) => view === key)?.[0] ?? 'tree',
    ref: params.get('ref') || 'HEAD',
    path: params.get('path') || '',
    cursor: params.get('cursor') || '',
    offset: params.get('offset') || '',
  };
  return { id, page };
}

function sizeLabel(size?: number) {
  if (size == null) return '';
  if (size < 1024) return size + ' B';
  return size < 1048576 ? (size / 1024).toFixed(1) + ' KB' : (size / 1048576).toFixed(1) + ' MB';
}

function useActivity(id: string, ref: string) {
  const [result, setResult] = useState<GitResult>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ repo: id, view: 'activity', ref });
    fetch(withBase('/api/git?' + params), { signal: controller.signal }).then(async response => {
      if (!response.ok) throw response.status;
      const next: GitResult = await response.json();
      if (!controller.signal.aborted) setResult(next);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, ref, attempt]);
  return { result, failed, retry: () => { setFailed(false); setAttempt(n => n + 1); } };
}

type Workspace = ReturnType<typeof useLocalFork>;
type Href = (next: Page, original?: boolean) => string;

function Project({ id, page, back, starred, toggle, heading, replaceHash }: {
  id: string; page: Page; back: () => void; starred: boolean; toggle: () => void;
  replaceHash: (hash: string) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
}) {
  const lib = libraries.get(id)!;
  const workspace = useLocalFork(id);
  const fork = page.fork ? workspace.fork : null;
  const ref = fork?.base || page.ref || 'HEAD';
  const { result, failed, retry } = useActivity(id, ref);
  const { counts, refresh } = useReviewCounts(id);
  const [panel, setPanel] = useState<Panel>(null);
  const { view } = page;
  const activity = result?.activity;
  const run = result?.run;
  const matchingRun = run && run.sha === result?.hash ? run : undefined;
  const branchCount = result?.refs.filter(row => row.kind === 'branch').length;
  const tagCount = result?.refs.filter(row => row.kind === 'tag').length;
  const href: Href = (next, original = false) => {
    const search = query({ ...next, ref: next.ref || (original ? 'HEAD' : ref),
      fork: next.fork || (!original && fork ? '1' : '') });
    return withBase(gitPage(id) + (search ? '?' + search : ''));
  };
  const openFork = (base: string) => {
    setPanel(null);
    window.location.href = href({ fork: '1', ref: base, path: page.path, view: view === 'file' || view === 'readme' ? view : 'tree' });
  };
  const openRef = (ref: string) => href({ ref }, true);
  const pipelinesLink = href({ view: 'pipelines', ref }, true);
  const sourcePage: Page = view === 'readme' ? { view: 'file', ref, path: 'README.md' } : { ...page, ref };
  const close = () => setPanel(null);
  const notice = failed ? <p role="status">Activity unavailable. <button type="button" onClick={retry}>Reload activity</button></p> :
    <p role="status">Loading activity…</p>;
  const openBranch = () => { setPanel('branch'); heading.current?.scrollIntoView?.({ block: 'start' }); };

  return (
    <>
      <header className="git-project-head">
        <a className="git-back" href={withBase('/git')} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
          event.preventDefault();
          back();
        }}>← All repositories</a>
        <div className="git-head-line">
          <h1 ref={heading} tabIndex={-1}><LibraryMark id={id} origin={ecosystemOf(lib)} />{lib.name}</h1>
          <span className="git-public">{fork ? 'Browser fork' : 'Public'}</span>
          <div className="git-actions">
            <Star active={starred} toggle={toggle} />
            <button type="button" className="git-btn" aria-expanded={panel === 'fork'} onClick={() => setPanel(panel === 'fork' ? null : 'fork')}>
              <i className="fa-solid fa-code-fork" aria-hidden="true" />{workspace.fork ? 'My fork' : 'Fork'}
            </button>
            <button type="button" className="git-btn git-primary" aria-expanded={panel === 'clone'}
              onClick={() => setPanel(panel === 'clone' ? null : 'clone')}>
              <i className="fa-solid fa-terminal" aria-hidden="true" />Clone
            </button>
          </div>
        </div>
        <div className="git-summary">
          <span>goported.com/{id}</span>
          {matchingRun ? <a className="git-badge" href={pipelinesLink}
            aria-label={'CI/CD ' + matchingRun.label + (matchingRun.dry ? ' · Dry run' : '') + ' · ' + matchingRun.version}>
            <span><i className="fa-solid fa-diagram-project" aria-hidden="true" /> CI/CD</span>
            <b>{matchingRun.label}{matchingRun.dry ? ' · Dry run' : ''}</b>
          </a> : activity?.ciPath && <a className="git-badge" href={href({ view: 'file', path: activity.ciPath, ref }, true)}
            title="View the PortCI configuration for this revision">
            <span><i className="fa-solid fa-diagram-project" aria-hidden="true" /> CI/CD</span><b>PortCI configured</b>
          </a>}
        </div>
        {panel && <ActionPanel key={panel} panel={panel} id={id} base={result?.hash} workspace={workspace}
          close={close} openFork={openFork} />}
        {fork && <div className="git-fork-note"><span><i className="fa-solid fa-code-branch" aria-hidden="true" /> {fork.branch} · This browser only</span>
          <a href={href({ view: 'changes' })}>Changes ({Object.keys(fork.files).length})</a>
          <a href={href({}, true)}>View original</a></div>}
      </header>
      <nav className="libtabs git-tabs" aria-label="Repository views">
        {tabs.map(([key, label, icon]) => {
          const active = view === key || (key === 'tree' && view === 'file');
          const count = isReview(key) ? counts?.[key] : undefined;
          return <a key={key} className={'libtab' + (active ? ' active' : '')}
            aria-current={active ? 'page' : undefined} aria-label={count == null ? label : label + ', ' + count + ' open'}
            href={href({ view: key }, Boolean(fork && isReview(key)))} onClick={close}>
            <i className={'fa-solid fa-' + icon} aria-hidden="true" />
            {key === 'refs' ? <>Branches<span className="git-tag-suffix"> &amp; tags</span></> :
              key === 'pulls' || key === 'stacks' ? <><span className="git-tab-full">{label}</span>
                <span className="git-tab-short">{key === 'pulls' ? 'PRs' : 'Stacks'}</span></> : label}
            {count != null && <span className="git-review-count" title={count + ' open'}>{count > 99 ? '99+' : count}</span>}</a>;
        })}
      </nav>
      {workspace.error && !panel && <p role="alert">{workspace.error}</p>}
      {isReview(view) ? <Reviews id={id} view={view} number={page.number}
        refName={ref} refresh={refresh} inspect={sha => { window.location.href = openRef(sha); }} navigate={(next, number) => {
          const url = href({ view: next, number });
          window.history.replaceState(window.history.state, '', url);
          replaceHash(window.location.hash);
        }} /> : <div className={'git-project-body' + (sourcePage.view === 'file' || view === 'pipelines' ? ' git-wide' : '')}>
        <div className="git-work">
          {page.fork && !workspace.fork && view !== 'changes' &&
            <p role="status">This local fork isn’t available here. Showing the original source.</p>}
          {view === 'releases' ? (result || failed ? <Releases id={id} refs={result?.refs ?? []} openRef={openRef} /> : notice) :
            view === 'pipelines' ? (result ? <Suspense fallback={<p role="status">Loading PortCI…</p>}>
              <Pipelines key={result.hash} id={id} hash={result.hash} runs={result.runs} openRef={openRef}
                config={activity?.ciPath ? { path: activity.ciPath,
                  href: href({ view: 'file', path: activity.ciPath, ref: result.hash }, true) } : undefined} />
            </Suspense> : notice) :
            view === 'contributors' ? (activity ? <Contributors activity={activity} /> : notice) :
            view === 'contribute' ? <Contribute id={id} openBranch={openBranch} /> :
            view === 'changes' ? (fork ?
              <ForkChanges workspace={workspace} id={id} fileHref={path => href({ path, view: 'file' })}
                onRemove={() => { window.location.href = href({}, true); }} /> :
              <p>This browser has no fork for {lib.name}. <a href={href({}, true)}>Browse the original</a></p>) :
              <Source key={query({ ...page, ref })} id={id} page={sourcePage} href={href}
                activity={activity} local={fork ? workspace : undefined} openBranch={openBranch} />}
        </div>
        <aside className="git-info" aria-label="About this repository">
          <section>
            <h2>About</h2>
            <p>{lib.tagline}</p>
            <div className="git-info-links">
              <Link href={'/lib/' + id}><i className="fa-solid fa-book-open" aria-hidden="true" />Documentation</Link>
              <Link href={repositoryPage(id)}><i className="fa-solid fa-box-open" aria-hidden="true" />Go Repository</Link>
              <a href={href({ view: 'refs' })}><i className="fa-solid fa-code-branch" aria-hidden="true" />
                {result ? (branchCount === 1 ? '1 branch' : branchCount + ' branches') + ' · ' +
                  (tagCount === 1 ? '1 tag' : tagCount + ' tags') : 'Browse revisions'}</a>
            </div>
          </section>
          {view !== 'contributors' && <section>{activity ? <>
            <Contributors compact activity={activity} />
            <a href={href({ view: 'contributors' })}>View activity →</a>
          </> : notice}</section>}
          {view !== 'pipelines' && <section>
            <h2>CI/CD</h2>
            {run && <p>{matchingRun ? 'This revision' : 'Recent release'} · {run.version}<br />
              <a href={href({ ref: run.sha }, true)}>{run.sha.slice(0, 8)}</a> · {run.label}{run.dry ? ' · Dry run' : ''}</p>}
            <div className="git-info-links">
              {activity?.ciPath && <a href={href({ view: 'file', path: activity.ciPath, ref }, true)}>Pipeline configuration</a>}
              <a href={pipelinesLink}>PortCI runs →</a>
            </div>
          </section>}
          <section>
            <h2>Contributions</h2>
            <p>Propose changes and follow the review on GoPorted.</p>
            <a href={href({ view: 'contribute' })}>How to contribute →</a>
          </section>
        </aside>
      </div>}
    </>
  );
}

function Source({ id, page, href, activity, local, openBranch }: {
  id: string; page: Page; href: Href; activity?: Activity; local?: Workspace; openBranch: () => void;
}) {
  const [data, setData] = useState<GitResult>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('');
  const { view, path = '', ref, offset } = page;
  const term = filter.trim().toLowerCase();
  const entries = data?.entries?.filter(item => item.name.toLowerCase().includes(term)) ?? [];
  const params = query({ ...page, fork: undefined });
  const endpoint = withBase('/api/git?repo=' + encodeURIComponent(id) + (params ? '&' + params : ''));
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw response.status;
      const result: GitResult = await response.json();
      if (!controller.signal.aborted) setData(result);
    }).catch(status => {
      if (!controller.signal.aborted) setError(status === 404 ? 'This path or revision could not be found.' :
        status === 429 ? 'Git is busy. Try again shortly.' : 'Couldn’t load this repository.');
    });
    return () => controller.abort();
  }, [endpoint, attempt]);

  const parts = path ? path.split('/') : [];
  const selected = data?.ref || ref || 'HEAD';
  const options = data?.refs.map(row => ({
    value: row.name, label: row.shortName + (row.kind === 'tag' ? ' · Tag' : ''),
  })) || [];
  if (!options.some(option => option.value === selected)) {
    options.unshift({ value: selected, label: /^[a-f0-9]{40}$/.test(selected) ? selected.slice(0, 9) : selected });
  }
  return (
    <>
      {error ? <p role="alert">{error}{' '}
        <button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Try again</button>
        {' · '}<a target="_blank" rel="noopener noreferrer" href={gitSource(id) + (params ? '?' + params : '')}>Open on Git server ↗</a>
      </p> : !data ? <p role="status">Loading source…</p> :
        <>
          <div className="git-toolbar">
            {local?.fork ? <strong>{local.fork.branch}</strong> :
              <ReleaseMenu label="Branch or tag" hideLabel value={selected} options={options}
                onChange={next => { window.location.href = href({ ref: next, view, path }, true); }} />}
            {!local && (view === 'tree' || view === 'refs') &&
              <button type="button" className="git-btn" onClick={openBranch}>
                <i className="fa-solid fa-code-branch" aria-hidden="true" />New branch</button>}
            {(view === 'tree' || view === 'file') && <nav aria-label="File path" className="git-path">
              <a href={href({})}>{id}</a>
              {parts.map((part, i) => <span key={i}> / {i === parts.length - 1 ? part :
                <a href={href({ path: parts.slice(0, i + 1).join('/') })}>{part}</a>}</span>)}
            </nav>}
            {data.entries && <label className="git-find">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
              <input type="search" aria-label={data.hasMore || page.cursor ? 'Find on this page' : 'Find in folder'}
                placeholder={data.hasMore || page.cursor ? 'Find on this page' : 'Find in folder'}
                value={filter} onChange={event => setFilter(event.target.value)} />
            </label>}
          </div>
          {activity?.latest && view === 'tree' && (
            <a className="git-latest" href={href({ view: 'commits' })}>
              <strong>{activity.latest.author}</strong>
              <span>{activity.latest.message}</span>
              <code>{activity.latest.hash.slice(0, 8)}</code>
              <time dateTime={activity.latest.date}>{activity.latest.date}</time>
            </a>
          )}
          {data.entries && <ul className="git-list">
            {path && <li><a href={href({ path: parts.slice(0, -1).join('/') })} aria-label="Parent directory">
              <i className="fa-solid fa-arrow-turn-up" aria-hidden="true" />..</a></li>}
            {entries.map(entry => {
              const directory = entry.type === 'tree';
              return <li key={entry.name}>
                {entry.type === 'other' ? <span>{entry.name}</span> :
                  <a href={href({ view: directory ? 'tree' : 'file', path: path ? path + '/' + entry.name : entry.name })}>
                    <i className={directory ? 'fa-solid fa-folder' : 'fa-regular fa-file-code'} aria-hidden="true" />
                    {entry.name}
                    {!directory && <small aria-hidden="true">{Object.hasOwn(local?.fork?.files || {}, path ? path + '/' + entry.name : entry.name)
                      ? 'Modified' : sizeLabel(entry.size)}</small>}
                  </a>}
              </li>;
            })}
            {!entries.length && <li><span role="status">{term ? 'No matching files on this page.' : 'Empty directory'}</span></li>}
          </ul>}
          {view === 'file' && (typeof data.text === 'string' ?
            <Suspense fallback={<p role="status">Loading file viewer…</p>}>
              <FileViewer path={path} text={data.text} local={local} id={id} refs={data.refs}
                currentHash={data.hash} refName={selected} permalink={href({ view: 'file', ref: data.hash, path }, true)}
                linkFor={(path, directory) => href({ path, view: directory ? 'tree' : 'file' })} />
            </Suspense> :
            <p>This file is binary or too large to preview. Clone the repository to open it locally.</p>)}
          {view === 'refs' && <ul className="git-list">
            {data.refs.map(row => <li key={row.name}><a href={href({ ref: row.name }, true)}>
              <i className={row.kind === 'tag' ? 'fa-solid fa-tag' : 'fa-solid fa-code-branch'} aria-hidden="true" />
              {row.shortName} <small>{row.kind === 'tag' ? 'Tag' : 'Branch'} · {row.hash.slice(0, 8)}</small>
            </a></li>)}
            {!data.refs.length && <li><span>No branches or tags found.</span></li>}
          </ul>}
          {data.commits && <ol className="git-list git-history">
            {data.commits.map(row => <li key={row.hash}><a href={href({ ref: row.hash }, true)}>
              <span>{row.message || 'Untitled commit'}<small>{row.author} · <time dateTime={row.date}>{row.date}</time></small></span>
              <code>{row.hash.slice(0, 8)}</code>
            </a></li>)}
            {!data.commits.length && <li><span>No commits found.</span></li>}
          </ol>}
          <div className="status-links">
            {(page.cursor || offset) && <a href={href({ view, path })}>First page</a>}
            {data.hasMore && <a href={href({ view, path, cursor: data.cursor,
              offset: view === 'commits' ? String(Number(offset || 0) + 25) : undefined })}>
              {view === 'commits' ? 'Older commits' : 'Next page'} →</a>}
          </div>
        </>}
    </>
  );
}

export default function GitBrowser() {
  const [hash, setHash] = useState('');
  const { stars, toggle, warning } = useStars();
  const [savedOnly, setSavedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, page } = readPage(hash);
  const lib = libraries.get(id);
  const term = query.trim().toLowerCase();
  const results = LIBS.filter(item => (!savedOnly || stars.includes(item.id)) && (!origin || ecosystemOf(item) === origin) &&
    [item.name, 'goported.com/' + item.id, item.node, ecosystemOf(item)].some(value => value?.toLowerCase().includes(term)));
  const groups = groupByOrigin(results.sort((a, b) => a.name.localeCompare(b.name, 'en')), ecosystemOf);
  const first = groups[0]?.[1][0];

  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);
  useEffect(() => {
    if (hash && !hash.includes('&section=')) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [hash]);

  return (
    <section className="view active status-page git-browser" id="view-git">
      {warning && <p role="status">{warning}</p>}
      {lib ? <Project key={id + ':' + page.ref} id={id} page={page} heading={heading} replaceHash={setHash}
        starred={stars.includes(id)} toggle={() => toggle(id)} back={() => {
          window.history.pushState(null, '', withBase('/git'));
          setHash('');
          requestAnimationFrame(() => input.current?.focus());
        }} /> : <>
        <header className="portal-page-head">
          <h1 ref={heading} tabIndex={-1}>Git</h1>
          <p className="lead">Browse source and documentation, compare revisions, track issues and review pull requests.</p>
          <div className="status-links">
            <a target="_blank" rel="noopener noreferrer" href={GO_GIT + '/review/account'}>My repositories ↗</a>
            <a target="_blank" rel="noopener noreferrer" href={GO_GIT + '/review/account?mode=signup'}>Create Git account ↗</a>
            <Link href="/repository">Go Repository →</Link>
            <Link href="/developers#git">Cloning guide →</Link>
            <Link href="/developers#contribute">Contribute →</Link>
          </div>
        </header>
        {id && <p role="alert">Repository not found. Choose a library below.</p>}
        <div className="status-filters">
          <label className="git-index-search">Find a repository
            <input type="search" ref={input} value={query} placeholder="Name or module path"
              onChange={event => setQuery(event.target.value)} onKeyDown={event => {
                if (!first || event.nativeEvent.isComposing) return;
                if (event.key === 'Enter') {
                  event.preventDefault();
                  window.location.href = withBase(gitPage(first.id));
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  document.getElementById('browse-' + first.id)?.focus();
                }
              }} />
          </label>
          <ReleaseMenu ecosystem label="Original ecosystem" value={origin} options={ecosystems} onChange={setOrigin} />
        </div>
        <div className="status-results">
          <span role="status">{results.length} of {LIBS.length} repositories</span>
          <button type="button" className="git-btn git-star" aria-pressed={savedOnly}
            onClick={() => setSavedOnly(!savedOnly)} title="Show repositories saved in this browser">
            <i className="fa-solid fa-star" aria-hidden="true" />Starred ({stars.length})
          </button>
          {(query || origin || savedOnly) && <button type="button" onClick={() => {
            setQuery(''); setOrigin(''); setSavedOnly(false); input.current?.focus();
          }}>Clear filters</button>}
        </div>
        {!results.length && <p className="status-empty">{savedOnly && !stars.length ? 'Select a star to save a repository on this device.' : 'No repositories match these filters.'}</p>}
        <div className="origin-catalog">
          {groups.map(([name, group]) => <section key={name} aria-label={name + ' repositories'}>
            <h2 className="origin-title"><EcosystemIcon name={name} />{name}<span>{group.length}</span></h2>
            {group.map(item => <article className="rel-lib" key={item.id}>
              <h3 className="git-index-line"><a id={'browse-' + item.id} className="git-index-link" href={withBase(gitPage(item.id))}
                aria-label={'Browse ' + item.name}>
                <LibraryMark id={item.id} origin={name} />
                <span>{item.name}</span>
                <code>goported.com/{item.id}</code>
                <span className="git-index-action">Browse <span aria-hidden="true">→</span></span>
              </a>
                <Star active={stars.includes(item.id)} name={item.name} toggle={() => toggle(item.id)} />
              </h3>
            </article>)}
          </section>)}
        </div>
      </>}
    </section>
  );
}
