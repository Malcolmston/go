'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LIBS } from '../../src/data';
import { withBase } from '../../src/basePath';
import { AceCode } from '../../src/components/AceCode';
import { EcosystemIcon, ecosystemOf } from '../../src/components/EcosystemIcon';
import { LibraryMark } from '../../src/components/LibraryMark';
import { groupByOrigin } from '../../src/libraryOrigins';
import { Chevron, ReleaseMenu } from '../../src/components/ReleaseMenu';
import { gitPage, GO_GIT, GO_PROXY, GO_REPOSITORY, repositoryPage } from '../../src/services';
import '../status-pages.css';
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

function RepositorySetup() {
  const proxies = GO_PROXY + ',https://proxy.golang.org,direct';
  return (
    <div className="repo-setup">
      <h2>Use the GoPorted proxy</h2>
      <p>Your imports stay under <code>goported.com</code>. Check your current settings before choosing a setup below.
        If you use private modules, keep your organization’s proxy and privacy rules in place.</p>
      <AceCode language="sh" label="Check your settings" text="go env GOPROXY GOPRIVATE" />

      <h3>Try a single download</h3>
      <p>Run this in Bash or Zsh to fetch Express without changing your saved settings.</p>
      <AceCode language="sh" label="One command" text={'GOPROXY=' + GO_PROXY + ' go mod download goported.com/express@v0.6.0'} />

      <h3>Use GoPorted by default</h3>
      <p>This optional setting applies across projects. Go checks GoPorted first. If a proxy returns 404 or 410,
        Go tries the next source. A shell variable overrides your saved setting.</p>
      <AceCode language="sh" label="Save and verify" text={'go env -w GOPROXY=' + proxies + '\ngo env GOPROXY'} />
      <p>Choose a version in Modules and run the install command from your project directory.
        For a new project, follow the <Link href="/howto#howto-install">installation guide</Link>.</p>

      <h3>Undo the change</h3>
      <p>Remove the saved override to use Go’s defaults. If you previously had a custom proxy, restore the value you recorded above instead.</p>
      <AceCode language="sh" label="Remove the saved override" text="go env -u GOPROXY" />
      <div className="status-links">
        <a href={GO_PROXY + '/v1/modules'} target="_blank" rel="noopener noreferrer">Module index (JSON) ↗</a>
      </div>
    </div>
  );
}

function ModuleDetail({ id, openSetup }: { id: string; openSetup: () => void }) {
  const lib = libraries.get(id);
  const path = 'goported.com/' + id;
  const { data, error, retry } = useRepository<Versions>(endpoint + '?module=' + encodeURIComponent(id));
  const [pin, setPin] = useState('');
  const selected = pin || data?.latest || data?.versions[0];
  const command = lib?.tool ? 'go install' : 'go get';

  return (
    <div className="repo-detail">
      {lib && <p>{lib.tagline}</p>}
      <div className="status-links">
        {lib && <Link href={'/lib/' + id}>Documentation</Link>}
        {lib ? <Link href={gitPage(id)}>View Git source</Link> :
          <a href={GO_GIT + '/v1/repositories/' + id} target="_blank" rel="noopener noreferrer">Git metadata ↗</a>}
      </div>

      {error ? <p role="alert">
        {error === 404 ? 'This module is unavailable in the Go repository.' : 'Couldn’t load versions.'}{' '}
        <button type="button" onClick={retry}>Try again</button>
      </p> : !data ? <p role="status">Loading versions…</p> :
        !selected ? <p role="status">No published versions yet.</p> :
          <>
            <div className="repo-install">
              <h4>{lib?.tool ? 'Install the command' : 'Add to your project'}</h4>
              <ReleaseMenu label="Version" hideLabel value={selected} onChange={setPin}
                options={data.versions.map(v => ({ value: v, label: v === data.latest ? v + ' · Latest' : v }))} />
            </div>
            <AceCode key={selected} language="sh" label="Terminal"
              text={command + ' ' + path + '@' + selected} />
            <p className="repo-note">Want to download directly from GoPorted?{' '}
              <a href={withBase(GO_REPOSITORY + '#setup')} onClick={event => {
                if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openSetup();
              }}>Open Setup</a>
            </p>
          </>}
    </div>
  );
}

export default function RepositoryBrowser() {
  const { data, error, retry } = useRepository<{ modules: string[] }>(endpoint);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [current, setCurrent] = useState('');
  const [setup, setSetup] = useState(true);
  const tabs = useRef<HTMLDivElement>(null);
  const switchingTabs = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const ids = data?.modules ?? localIds;
  const term = query.trim().toLowerCase();
  const modules = ids.map(id => {
    const lib = libraries.get(id);
    return { id, name: lib?.name || id, upstream: lib?.node, origin: lib ? ecosystemOf(lib) : 'Go' };
  });
  const origins = groupByOrigin(modules, item => item.origin);
  const options = [
    { value: '', label: 'All ecosystems', count: ids.length },
    ...origins.map(([value, group]) => ({ value, label: value, count: group.length })),
  ];
  const matches = modules.filter(({ id, name, upstream, origin }) =>
    (!source || source === origin) && ['goported.com/' + id, name, upstream, origin]
      .some(value => value?.toLowerCase().includes(term)));
  const groups = groupByOrigin(matches.sort((a, b) => a.name.localeCompare(b.name, 'en')), item => item.origin);
  const first = groups[0]?.[1][0];

  useEffect(() => {
    function sync() {
      const hash = window.location.hash;
      const match = /^#module-([a-z0-9][a-z0-9_-]{0,62})$/.exec(hash);
      const showModules = hash === '#modules' || !!match;
      setSetup(!showModules);
      if (hash !== '#setup') setCurrent(match?.[1] || '');
    }
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  // A direct link may name a newly published module absent from the local catalog.
  useEffect(() => {
    if (switchingTabs.current) {
      switchingTabs.current = false;
      tabs.current?.scrollIntoView?.({ block: 'start' });
      return;
    }
    if (setup || !current) return;
    const row = document.getElementById('module-' + current);
    row?.querySelector('button')?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'start' });
  }, [current, ids, setup]);

  function changeTab(showSetup: boolean) {
    if (showSetup === setup) return;
    const modulesPath = current ? repositoryPage(current) : GO_REPOSITORY + '#modules';
    window.history.pushState(null, '', withBase(showSetup ? GO_REPOSITORY + '#setup' : modulesPath));
    switchingTabs.current = true;
    setSetup(showSetup);
    tabs.current?.querySelectorAll('button')[showSetup ? 0 : 1]?.focus({ preventScroll: true });
  }

  function choose(id: string) {
    if (id === current) return;
    window.history.pushState(null, '', withBase(id ? repositoryPage(id) : GO_REPOSITORY + '#modules'));
    setCurrent(id);
  }

  return (
    <section className="view active status-page repo-browser" id="view-repository">
      <header className="portal-page-head">
        <h1>Go Repository</h1>
        <p className="lead">Configure the GoPorted proxy or choose a published module version to install.</p>
        <div className="status-links">
          <Link href="/howto#howto-install">Installation guide →</Link>
          <Link href="/git">Browse Git →</Link>
        </div>
      </header>
      <div className="libtabs repo-tabs" ref={tabs} role="tablist" aria-label="Go Repository sections"
        onKeyDown={event => {
          const key = event.key;
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(key)) return;
          event.preventDefault();
          changeTab(key === 'Home' ? true : key === 'End' ? false : !setup);
        }}>
        {['Setup', 'Modules'].map(label => {
          const active = setup === (label === 'Setup');
          const panel = 'repository-' + label.toLowerCase();
          return (
            <button key={label} id={panel + '-tab'} type="button" role="tab" className={'libtab' + (active ? ' active' : '')}
              aria-selected={active} aria-controls={panel} tabIndex={active ? 0 : -1} onClick={() => changeTab(label === 'Setup')}>
              {label}
            </button>
          );
        })}
      </div>
      <div id="repository-setup" role="tabpanel" aria-labelledby="repository-setup-tab" hidden={!setup}>
        {setup && <RepositorySetup />}
      </div>
      <div id="repository-modules" role="tabpanel" aria-labelledby="repository-modules-tab" hidden={setup}>
        <div className="status-filters">
          <label className="repo-search">Find a module
            <input type="search" ref={input} value={query} placeholder="Name or module path"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (!first || event.nativeEvent.isComposing) return;
                if (event.key === 'Enter') {
                  // The chosen row receives focus before keyup. Suppress the
                  // browser's second activation of that disclosure button.
                  event.preventDefault();
                  choose(first.id);
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  document.getElementById('module-' + first.id)?.querySelector('button')?.focus();
                }
              }} />
          </label>
          <ReleaseMenu ecosystem label="Original ecosystem" value={source} options={options} onChange={setSource} />
        </div>
        <div className="status-results">
          <span role="status">{matches.length} of {ids.length} modules</span>
          {(query || source) && <button type="button" onClick={() => {
            setQuery(''); setSource(''); input.current?.focus();
          }}>Clear filters</button>}
        </div>
        {!!error && <p role="alert">Showing the bundled library list.{' '}
          <button type="button" onClick={retry}>Reload modules</button></p>}
        {current && data && !ids.includes(current) && <p role="alert">The requested module is unavailable.</p>}
        {!matches.length && <p className="status-empty">{term || source ? 'No modules match these filters.' : 'No modules available.'}</p>}
        <div className="origin-catalog">
          {groups.map(([origin, group]) => (
            <section key={origin} aria-label={origin + ' modules'}>
              <h2 className="origin-title"><EcosystemIcon name={origin} />{origin}<span>{group.length}</span></h2>
              {group.map(({ id, name }) => {
                const open = id === current;
                return (
                  <article className="rel-lib" id={'module-' + id} key={id}>
                    <h3>
                      <button className="repo-toggle" type="button" aria-expanded={open}
                        aria-controls={'install-' + id} aria-label={(open ? 'Hide' : 'Show') + ' versions for ' + name}
                        onClick={() => choose(open ? '' : id)}>
                        <LibraryMark id={id} origin={origin} />
                        <span>{name}</span>
                        <code>goported.com/{id}</code>
                        <span className="repo-action">{open ? 'Close' : 'Install'}<Chevron /></span>
                      </button>
                    </h3>
                    <div hidden={!open} id={'install-' + id}>{open && <ModuleDetail id={id} openSetup={() => changeTab(true)} />}</div>
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
