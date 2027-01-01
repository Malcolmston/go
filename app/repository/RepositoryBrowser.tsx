'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LIBS } from '../../src/data';
import { withBase } from '../../src/basePath';
import { AceCode } from '../../src/components/AceCode';
import { EcosystemIcon, ecosystemOf } from '../../src/components/EcosystemIcon';
import { LibraryMark } from '../../src/components/LibraryMark';
import { ReleaseMenu } from '../../src/components/ReleaseMenu';
import { gitSource, GO_GIT, GO_PROXY, repositoryPage } from '../../src/services';
import './repository.css';

const libraries = new Map(LIBS.map(lib => [lib.id, lib]));
const localIds = Array.from(libraries.keys()).sort();
const endpoint = withBase('/api/repository');
type Versions = { versions: string[]; latest: string | null };

function useRepository<T>(url: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw response.status;
      const result: T = await response.json();
      if (!controller.signal.aborted) setData(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(typeof reason === 'number' ? reason : 503);
    });
    return () => controller.abort();
  }, [url, attempt]);
  return { data, error, retry: () => { setError(0); setAttempt(n => n + 1); } };
}

function ModuleDetail({ id }: { id: string }) {
  const lib = libraries.get(id);
  const origin = lib ? ecosystemOf(lib) : 'Go';
  const path = 'goported.com/' + id;
  const { data, error, retry } = useRepository<Versions>(endpoint + '?module=' + encodeURIComponent(id));
  const [pin, setPin] = useState('');
  const selected = pin || data?.latest || data?.versions[0];
  const command = lib?.tool ? 'go install' : 'go get';

  return (
    <article className="repo-detail" aria-labelledby="repo-name">
      <header>
        <LibraryMark id={id} origin={origin} />
        <div>
          <h2 id="repo-name" tabIndex={-1}>{lib?.name || id}</h2>
          <code>{path}</code>
        </div>
        <span className="repo-origin"><EcosystemIcon name={origin} />{origin}</span>
      </header>
      {lib && <p>{lib.tagline}</p>}
      <div className="repo-links">
        {lib && <Link href={'/lib/' + id}><i className="fa-solid fa-book-open" aria-hidden="true" />Documentation</Link>}
        <a href={lib ? gitSource(id) : GO_GIT + '/v1/repositories/' + id} target="_blank" rel="noopener noreferrer">
          <i className="fa-solid fa-code-branch" aria-hidden="true" />{lib ? 'View Git source' : 'Git metadata'}
        </a>
        <a href={GO_PROXY + '/' + path + '/@v/list'} target="_blank" rel="noopener noreferrer">
          Version list <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
        </a>
      </div>

      {error ? <p className="repo-message" role="alert">
        {error === 404 ? 'This module is unavailable in the Go repository.' : 'Couldn’t load versions.'}{' '}
        <button type="button" onClick={retry}>Try again</button>
      </p> : !data ? <p role="status">Loading versions…</p> :
        !selected ? <p role="status">No published versions yet.</p> :
          <>
            <div className="repo-install">
              <h3>{lib?.tool ? 'Install the command' : 'Add to your project'}</h3>
              <ReleaseMenu label="Version" hideLabel value={selected} onChange={setPin}
                options={data.versions.map(v => ({ value: v, label: v === data.latest ? v + ' · Latest' : v }))} />
            </div>
            <AceCode key={selected} language="sh" label="Terminal"
              text={'GOPROXY=' + GO_PROXY + ',https://proxy.golang.org,direct ' + command + ' ' + path + '@' + selected} />
            <p className="repo-note">{lib?.tool ? 'Run this command in your shell.' : 'Run this in a directory with a go.mod file.'}{' '}
              The proxy setting applies only to this command. <Link href="/howto#howto-install">Installation guide</Link></p>
          </>}
    </article>
  );
}

function focusModule() {
  const heading = document.getElementById('repo-name');
  heading?.focus({ preventScroll: true });
  const compact = window.matchMedia?.('(max-width: 760px)').matches;
  heading?.scrollIntoView?.({ block: compact ? 'start' : 'nearest' });
}

export default function RepositoryBrowser() {
  const { data, error, retry } = useRepository<{ modules: string[] }>(endpoint);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLElement>(null);
  const focusOnSelect = useRef(false);
  const ids = data?.modules ?? localIds;
  const term = query.trim().toLowerCase();
  const matches = ids.filter(id => {
    const lib = libraries.get(id);
    return !term || ['goported.com/' + id, lib?.name, lib?.node, lib && ecosystemOf(lib)]
      .some(value => value?.toLowerCase().includes(term));
  });

  useEffect(() => {
    function sync() {
      const match = /^#module-([a-z0-9][a-z0-9_-]{0,62})$/.exec(window.location.hash);
      setCurrent(match?.[1] || 'express');
    }
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    if (focusOnSelect.current) {
      focusOnSelect.current = false;
      focusModule();
    }
  }, [current]);

  // Scroll only the module list, never the page behind it.
  useEffect(() => {
    const menu = list.current;
    if (!menu) return;
    const item = menu.querySelector<HTMLElement>('[aria-current]');
    const offset = item ? item.offsetTop - (menu.clientHeight - item.offsetHeight) / 2 : 0;
    // Start on a row boundary so the first visible module remains legible.
    menu.scrollTop = item?.offsetHeight && !term ? Math.round(offset / item.offsetHeight) * item.offsetHeight : 0;
  }, [current, ids, term]);

  function choose(id: string) {
    if (id === current) return focusModule();
    window.history.pushState(null, '', withBase(repositoryPage(id)));
    focusOnSelect.current = true;
    setCurrent(id);
  }

  const tabStop = matches.includes(current) ? current : matches[0];
  return (
    <section className="view active repo-browser" id="view-repository">
      <h1>Go Repository</h1>
      <p className="lead">Find a module and pin a version from{' '}
        <a href={GO_PROXY + '/v1/modules'} target="_blank" rel="noopener noreferrer">repository.goported.com</a>.</p>
      <div className="repo-workspace">
        <div className="repo-index">
          <label htmlFor="repo-search">Modules <span role="status">{term ? matches.length + ' of ' : ''}{ids.length}</span></label>
          <div className="repo-search">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input id="repo-search" type="search" ref={input} value={query} placeholder="Name or module path"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Enter' && matches.length) choose(matches[0]);
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  list.current?.querySelector('a')?.focus();
                }
              }} />
          </div>
          {!!error && <p className="repo-message" role="alert">Showing the bundled library list.{' '}
            <button type="button" onClick={retry}>Reload modules</button></p>}
          <nav ref={list} className="repo-results" aria-label="Go modules"
            onKeyDown={event => {
              const item = event.target;
              if (!(item instanceof HTMLAnchorElement)) return;
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              const next = event.key === 'ArrowDown' ? item.nextElementSibling : item.previousElementSibling;
              if (next instanceof HTMLElement) next.focus();
              else if (event.key === 'ArrowUp') input.current?.focus();
            }}>
            {matches.map(id => {
              const lib = libraries.get(id);
              const origin = lib ? ecosystemOf(lib) : 'Go';
              return (
                <a key={id} tabIndex={id === tabStop ? 0 : -1} href={withBase(repositoryPage(id))} aria-current={current === id ? 'true' : undefined}
                  aria-label={(lib?.name || id) + ' (' + origin + ')'}
                  onClick={event => {
                    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    choose(id);
                  }}>
                  <LibraryMark id={id} origin={origin} />
                  <span>{lib?.name || id}</span>
                  <span className="repo-origin"><EcosystemIcon name={origin} />{origin}</span>
                </a>
              );
            })}
            {!matches.length && <p className="repo-message" role="status">
              {term ? <>No matching modules. <button type="button" onClick={() => { setQuery(''); input.current?.focus(); }}>Clear search</button></> :
                'No modules available.'}
            </p>}
          </nav>
        </div>
        {current && <ModuleDetail key={current} id={current} />}
      </div>
    </section>
  );
}
