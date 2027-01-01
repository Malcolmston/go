'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LIBS } from '../../src/data';
import { withBase } from '../../src/basePath';
import { gitPage, gitSource, GO_GIT, repositoryPage } from '../../src/services';
import { groupByOrigin } from '../../src/libraryOrigins';
import { EcosystemIcon, ecosystemOf } from '../../src/components/EcosystemIcon';
import { LibraryMark } from '../../src/components/LibraryMark';
import { ReleaseMenu } from '../../src/components/ReleaseMenu';
import { AceCode, type Language } from '../../src/components/AceCode';
import '../status-pages.css';
import '../repository/repository.css';
import './git.css';

const libraries = new Map(LIBS.map(lib => [lib.id, lib]));
const ecosystems = [
  { label: 'All ecosystems', value: '', count: LIBS.length },
  ...groupByOrigin(LIBS, ecosystemOf).map(([name, group]) => ({ value: name, label: name, count: group.length })),
];
const extensions = new Map<string, Language>([
  ['go', 'golang'], ['mod', 'golang'], ['md', 'markdown'], ['sh', 'sh'], ['html', 'html'],
  ['js', 'javascript'], ['mjs', 'javascript'], ['json', 'javascript'], ['py', 'python'],
  ['sql', 'sql'], ['rb', 'ruby'], ['java', 'java'], ['rs', 'rust'], ['ex', 'elixir'],
  ['c', 'c_cpp'], ['h', 'c_cpp'], ['cpp', 'c_cpp'],
]);

type View = 'tree' | 'file' | 'commits' | 'refs';
type Page = { view?: View; ref?: string; path?: string; cursor?: string; offset?: string };
type GitResult = {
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
  const page: Page = {
    view: view === 'file' || view === 'commits' || view === 'refs' ? view : 'tree',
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

function Source({ id, page }: { id: string; page: Page }) {
  const [data, setData] = useState<GitResult>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { view, path = '', ref, offset } = page;
  const params = query(page);
  const endpoint = withBase('/api/git?repo=' + encodeURIComponent(id) + (params ? '&' + params : ''));
  const href = (next: Page) => {
    const search = query({ ...next, ref: next.ref || ref });
    return withBase(gitPage(id) + (search ? '?' + search : ''));
  };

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
  const tabs = [['tree', 'Files'], ['commits', 'Commits'], ['refs', 'Branches & tags']] as const;

  return (
    <>
      <nav className="libtabs git-tabs" aria-label="Repository views">
        {tabs.map(([key, label]) => {
          const active = view === key || (key === 'tree' && view === 'file');
          return <a key={key} className={'libtab' + (active ? ' active' : '')}
            aria-current={active ? 'page' : undefined} href={href({ view: key })}>{label}</a>;
        })}
      </nav>
      {error ? <p role="alert">{error}{' '}
        <button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Try again</button>
        {' · '}<a href={gitSource(id) + (params ? '?' + params : '')}>Open on Git server ↗</a>
      </p> : !data ? <p role="status">Loading source…</p> :
        <>
          <div className="git-toolbar">
            <ReleaseMenu label="Branch or tag" hideLabel value={selected} options={options}
              onChange={next => { window.location.href = href({ ref: next, view, path }); }} />
            {(view === 'tree' || view === 'file') && <nav aria-label="File path" className="git-path">
              <a href={href({})}>{id}</a>
              {parts.map((part, i) => <span key={i}> / {i === parts.length - 1 ? part :
                <a href={href({ path: parts.slice(0, i + 1).join('/') })}>{part}</a>}</span>)}
            </nav>}
            <span className="git-count">{view === 'tree' ? data.entries?.length + (data.hasMore ? '+' : '') +
              (data.entries?.length === 1 ? ' entry' : ' entries') : null}</span>
          </div>
          {data.entries && <ul className="git-list">
            {path && <li><a href={href({ path: parts.slice(0, -1).join('/') })} aria-label="Parent directory">
              <i className="fa-solid fa-arrow-turn-up" aria-hidden="true" />..</a></li>}
            {data.entries.map(entry => {
              const directory = entry.type === 'tree';
              return <li key={entry.name}>
                {entry.type === 'other' ? <span>{entry.name}</span> :
                  <a href={href({ view: directory ? 'tree' : 'file', path: path ? path + '/' + entry.name : entry.name })}>
                    <i className={directory ? 'fa-solid fa-folder' : 'fa-regular fa-file-code'} aria-hidden="true" />
                    {entry.name}
                    {!directory && <small aria-hidden="true">{sizeLabel(entry.size)}</small>}
                  </a>}
              </li>;
            })}
            {!data.entries.length && <li><span>Empty directory</span></li>}
          </ul>}
          {view === 'file' && (typeof data.text === 'string' ?
            <AceCode label={parts.at(-1) || path} text={data.text} numbered
              language={extensions.get(path.split('.').pop()?.toLowerCase() || '') || 'text'} /> :
            <p>This file is binary or too large to preview. Clone the repository to open it locally.</p>)}
          {view === 'refs' && <ul className="git-list">
            {data.refs.map(row => <li key={row.name}><a href={href({ ref: row.name })}>
              <i className={row.kind === 'tag' ? 'fa-solid fa-tag' : 'fa-solid fa-code-branch'} aria-hidden="true" />
              {row.shortName} <small>{row.kind === 'tag' ? 'Tag' : 'Branch'} · {row.hash.slice(0, 8)}</small>
            </a></li>)}
            {!data.refs.length && <li><span>No branches or tags found.</span></li>}
          </ul>}
          {data.commits && <ol className="git-list git-history">
            {data.commits.map(row => <li key={row.hash}><a href={href({ ref: row.hash })}>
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
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, page } = readPage(hash);
  const lib = libraries.get(id);
  const term = query.trim().toLowerCase();
  const results = LIBS.filter(item => (!origin || ecosystemOf(item) === origin) &&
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
    if (hash) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [hash]);

  return (
    <section className="view active status-page repo-browser git-browser" id="view-git">
      {lib ? <>
        <header className="portal-page-head">
          <a className="git-back" href={withBase('/git')} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
            event.preventDefault();
            window.history.pushState(null, '', withBase('/git'));
            setHash('');
            requestAnimationFrame(() => input.current?.focus());
          }}>← All repositories</a>
          <h1 ref={heading} tabIndex={-1}><LibraryMark id={id} origin={ecosystemOf(lib)} />{lib.name}</h1>
          <p className="lead">{lib.tagline}</p>
          <div className="status-links">
            <Link href={'/lib/' + id}>Documentation</Link>
            <Link href={repositoryPage(id)}>Go Repository</Link>
            <Link href="/developers#contribute">Contribute</Link>
          </div>
          <details className="git-clone"><summary>Clone repository</summary>
            <AceCode language="sh" label="Terminal" text={'git -c http.version=HTTP/1.1 clone ' + GO_GIT + '/' + id + '.git'} />
          </details>
        </header>
        <Source key={hash} id={id} page={page} />
      </> : <>
        <header className="portal-page-head">
          <h1 ref={heading} tabIndex={-1}>Git</h1>
          <p className="lead">Browse library source code, read commit history or check out a branch or release tag.</p>
          <div className="status-links">
            <Link href="/repository">Go Repository →</Link>
            <Link href="/developers#git">Cloning guide →</Link>
            <Link href="/developers#contribute">Contribute →</Link>
          </div>
        </header>
        {id && <p role="alert">Repository not found. Choose a library below.</p>}
        <div className="status-filters">
          <label className="repo-search">Find a repository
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
          {(query || origin) && <button type="button" onClick={() => {
            setQuery(''); setOrigin(''); input.current?.focus();
          }}>Clear filters</button>}
        </div>
        {!results.length && <p className="status-empty">No repositories match these filters.</p>}
        <div className="origin-catalog">
          {groups.map(([name, group]) => <section key={name} aria-label={name + ' repositories'}>
            <h2 className="origin-title"><EcosystemIcon name={name} />{name}<span>{group.length}</span></h2>
            {group.map(item => <article className="rel-lib" key={item.id}>
              <h3><a id={'browse-' + item.id} className="repo-toggle" href={withBase(gitPage(item.id))}
                aria-label={'Browse ' + item.name}>
                <LibraryMark id={item.id} origin={name} />
                <span>{item.name}</span>
                <code>goported.com/{item.id}</code>
                <span className="repo-action">Browse <span aria-hidden="true">→</span></span>
              </a></h3>
            </article>)}
          </section>)}
        </div>
      </>}
    </section>
  );
}
