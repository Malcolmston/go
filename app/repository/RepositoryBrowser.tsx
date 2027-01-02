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
import { copyTextAsync } from 'go-ui';
import SymbolResults from './SymbolResults';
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

const setupSteps = [
  ['settings', 'Check settings'], ['download', 'Try a download'],
  ['defaults', 'Set the default proxy'], ['restore', 'Restore defaults'],
];

function RepositorySetup() {
  const proxies = GO_PROXY + ',https://proxy.golang.org,direct';
  return (
    <div className="repo-setup">
      <div className="repo-guide">
        <h2><i aria-hidden="true" className="fa-solid fa-book-open" /> Go module proxy</h2>
        <p>Use <code>repository.goported.com</code> to download modules with the Go toolchain.
          Keep <code>goported.com</code> in your imports.</p>
        <h3 id="proxy-settings" tabIndex={-1}>Check settings</h3>
        <p>Save your current values first. If you use private modules, keep your organization’s proxy and privacy rules in place.</p>
        <AceCode language="sh" label="Check your settings" text="go env GOPROXY GOPRIVATE" />
        <h3 id="proxy-download" tabIndex={-1}>Try a download</h3>
        <p>Fetch Express once in Bash or Zsh without changing your saved settings.</p>
        <AceCode language="sh" label="One command" text={'GOPROXY=' + GO_PROXY + ' go mod download goported.com/express@v0.6.0'} />
        <h3 id="proxy-defaults" tabIndex={-1}>Set the default proxy</h3>
        <p>This optional setting applies across projects. Go tries the next source when a proxy returns 404 or 410.
          A shell variable overrides your saved setting.</p>
        <AceCode language="sh" label="Save and verify" text={'go env -w GOPROXY=' + proxies + '\ngo env GOPROXY'} />
        <p>Choose a version in Modules and run the install command from your project directory.</p>
        <h3 id="proxy-restore" tabIndex={-1}>Restore defaults</h3>
        <p>Remove the saved override to use Go’s defaults. If you had a custom proxy, restore the value you recorded above instead.</p>
        <AceCode language="sh" label="Remove the saved override" text="go env -u GOPROXY" />
      </div>
      <nav aria-label="Setup guide">
        <strong>On this page</strong>
        {setupSteps.map(([key, label]) => <a key={key} href={'#proxy-' + key}>{label}</a>)}
        <strong>Resources</strong>
        <Link href="/howto#howto-install">Installation guide</Link>
        <Link href="/git">Browse Git</Link>
        <a href={GO_PROXY + '/v1/modules'} target="_blank" rel="noopener noreferrer">Module index (JSON) ↗</a>
      </nav>
    </div>
  );
}

function CopyPath({ path }: { path: string }) {
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <button type="button" className="repo-copy" aria-label={'Copy module path ' + path}
    title="Copy module path" onClick={async () => setNotice(await copyTextAsync(path) ? 'Copied' : 'Copy failed')}>
    <i aria-hidden="true" className={'fa-' + (notice === 'Copied' ? 'solid fa-check' : 'regular fa-copy')} />
    <span aria-live="polite">{notice}</span>
  </button>;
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
  const input = useRef<HTMLInputElement>(null);
  const ids = data?.modules ?? localIds;
  const term = query.trim().toLowerCase();
  const hash = query.indexOf('#');
  const symbols = hash !== -1;
  const symbolQuery = symbols ? query.slice(hash + 1).trim() : '';
  const scope = symbols ? term.split('#')[0].trim() : '';
  const modules = ids.map(id => {
    const lib = libraries.get(id);
    return { id, lib, path: 'goported.com/' + id, name: lib?.name || id, origin: lib ? ecosystemOf(lib) : 'Go' };
  });
  type Module = typeof modules[number];
  const exact = (item: Module, value: string) =>
    item.id === value || item.path === value || item.name.toLowerCase() === value;
  const scoped = scope ? modules.find(item => exact(item, scope)) : undefined;
  const options = [
    { value: '', label: 'All ecosystems', count: ids.length },
    ...groupByOrigin(modules, item => item.origin).map(([value, group]) => ({ value, label: value, count: group.length })),
  ];
  const words = term.split(/\s+/);
  const matches = modules.filter(({ id, name, lib, origin }) => {
    if (source && source !== origin) return false;
    if (!term) return true;
    const text = ['goported.com/' + id, name, lib?.node, origin, lib?.tagline, ...(lib?.tags ?? [])].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
  const groups = groupByOrigin(matches.sort((a, b) => a.name.localeCompare(b.name, 'en')), item => item.origin);
  const best = matches.find(item => exact(item, term));
  const first = best || groups[0]?.[1][0];

  useEffect(() => {
    function sync() {
      const hash = window.location.hash;
      const match = /^#module-([a-z0-9][a-z0-9_-]{0,62})$/.exec(hash);
      const section = setupSteps.some(([key]) => hash === '#proxy-' + key);
      setSetup(hash !== '#modules' && !match);
      if (hash !== '#setup' && !section) setCurrent(match?.[1] || '');
      if (section) requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.());
    }
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable],[role="combobox"]')) return;
      event.preventDefault();
      input.current?.focus();
    }
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    window.addEventListener('keydown', focusSearch);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
      window.removeEventListener('keydown', focusSearch);
    };
  }, []);

  // A history entry for a specific module takes precedence over stale filters.
  const visible = matches.some(item => item.id === current) && !symbols;
  useEffect(() => {
    if (setup || !current) return;
    if (!visible && ids.includes(current)) {
      setSource('');
      setQuery('');
      return;
    }
    const row = document.getElementById('module-' + current);
    if (!row) return;
    if (!tabs.current?.contains(document.activeElement)) row.querySelector('button')?.focus({ preventScroll: true });
    const rect = row.getBoundingClientRect();
    if (rect.top < 72 || rect.top > window.innerHeight - 340) row.scrollIntoView?.({ block: 'start' });
  }, [current, ids, setup, visible]);

  function showModules(id: string) {
    const path = id ? repositoryPage(id) : GO_REPOSITORY + '#modules';
    if (setup || current !== id) window.history.pushState(null, '', withBase(path));
    setCurrent(id);
    setSetup(false);
  }

  function changeTab(showSetup: boolean) {
    if (showSetup === setup) return;
    if (showSetup) {
      window.history.pushState(null, '', withBase(GO_REPOSITORY + '#setup'));
      setSetup(true);
    } else showModules(current);
    tabs.current?.querySelectorAll('button')[showSetup ? 0 : 1]?.focus({ preventScroll: true });
    document.getElementById('view-repository')?.scrollIntoView?.({ block: 'start' });
  }

  // The selected version stays mounted when visiting Setup. A new search
  // replaces the disclosure and its URL together, even when filters match zero.
  function filter(value: string, origin: string) {
    if (current) {
      if (!setup) window.history.replaceState(null, '', withBase(GO_REPOSITORY + '#modules'));
      setCurrent('');
    }
    setQuery(value);
    setSource(value.includes('#') ? '' : origin);
  }

  function submit() {
    const id = symbols ? '' : best?.id || (!setup && term ? first?.id : '') || '';
    showModules(id);
    if (!id) input.current?.focus();
    else if (id === current) document.getElementById('module-' + id)?.querySelector('button')?.focus();
  }

  return (
    <section className="view active repo-browser" id="view-repository" data-setup={setup}>
      <header className="repo-header">
        <h1 className="sr-only">Go Repository</h1>
        {setup && <div className="repo-gopher" aria-hidden="true" />}
        <div className="repo-tools">
          <form role="search" className="repo-search" aria-label="Go Repository"
            onSubmit={event => { event.preventDefault(); submit(); }}>
            <label>
              <i aria-hidden="true" className="fa-solid fa-magnifying-glass" />
              <input type="search" ref={input} value={query} aria-label="Find a module"
                aria-describedby="repo-hint" aria-keyshortcuts="/" autoComplete="off" spellCheck={false}
                placeholder="Search modules or #symbols"
                onChange={event => filter(event.target.value, setup ? '' : source)}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    submit();
                  } else if (event.key === 'ArrowDown' && !setup && !symbols && first) {
                    event.preventDefault();
                    document.getElementById('module-' + first.id)?.querySelector('button')?.focus();
                  }
                }} />
              {!query && <kbd aria-hidden="true">/</kbd>}
            </label>
            <button type="submit">Search</button>
          </form>
          {!setup && !symbols && <ReleaseMenu ecosystem label="Original ecosystem" hideLabel
            value={source} options={options} onChange={value => filter(query, value)} />}
        </div>
        <div className="repo-hint" id="repo-hint">
          {setup ? <>Try {['express', 'goported.com/axios', 'express #Listen'].map((example, i) =>
            <span key={example}>{i === 1 ? ', ' : i === 2 ? ' or ' : ''}
              <button type="button" onClick={() => {
                filter(example, '');
                const target = modules.find(item => exact(item, example))?.id;
                showModules(target || '');
                if (!target) input.current?.focus();
              }}>{example}</button>
            </span>)}</> : <>Search by name, module path or description. Use <code>#</code> before a symbol.</>}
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
        {setup && <>
          <RepositorySetup />
          <p className="repo-credit">
            <a href="https://pkg.go.dev/static/shared/gopher/package-search-700x300.jpeg" target="_blank" rel="noopener noreferrer">Go gopher</a> by Renee French
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · Colors adjusted for dark mode
          </p>
        </>}
      </div>
      <div id="repository-modules" role="tabpanel" aria-labelledby="repository-modules-tab" hidden={setup}>
        <div className="repo-summary">
          {!symbols && <span role="status">{matches.length} of {ids.length} modules</span>}
          {(query || source) && <button type="button" onClick={() => {
            filter('', ''); input.current?.focus();
          }}>Clear filters</button>}
        </div>
        {!!error && <p role="alert">Showing the bundled library list.{' '}
          <button type="button" onClick={retry}>Reload modules</button></p>}
        {current && data && !ids.includes(current) && <p role="alert">The requested module is unavailable.</p>}
        {symbols ? !setup && (
          !symbolQuery ? <p role="status">Type a Go symbol after #, such as #Listen.</p> :
          scope && !scoped ? <p role="status">No module matches “{scope}”. Try a module name or path before #.</p> :
          <SymbolResults query={symbolQuery} library={scoped?.id} />
        ) : <>
          {!matches.length && <p role="status">{term || source ? 'No modules match these filters.' : 'No modules available.'}</p>}
          {groups.map(([origin, group]) => (
            <section className="repo-group" key={origin} aria-label={origin + ' modules'}>
              <h2><EcosystemIcon name={origin} />{origin}<span>{group.length}</span></h2>
              {group.map(({ id, name, lib, path }) => {
                const open = id === current;
                return (
                  <article className="repo-result" id={'module-' + id} key={id} aria-label={name}>
                    <h3>
                      <button className="repo-toggle" type="button" aria-expanded={open}
                        aria-controls={'install-' + id} aria-label={(open ? 'Hide' : 'Show') + ' versions for ' + name}
                        onClick={() => showModules(open ? '' : id)}>
                        <LibraryMark id={id} origin={origin} />
                        <span className="repo-name">{name} <span>({path})</span></span>
                        <span className="repo-action">{open ? 'Close' : 'Versions'}<Chevron /></span>
                      </button>
                    </h3>
                    <div className="repo-info">
                      {lib && <p>{lib.tagline}</p>}
                      <div className="repo-meta">
                        <span>{lib?.tool ? 'Command' : 'Module'}</span>
                        {lib ? <>
                          <Link prefetch={false} href={'/lib/' + id}>Documentation</Link>
                          <Link prefetch={false} href={gitPage(id)}>View Git source</Link>
                        </> : <a href={GO_GIT + '/v1/repositories/' + id} target="_blank" rel="noopener noreferrer">Git metadata ↗</a>}
                        <CopyPath path={path} />
                      </div>
                      <div hidden={!open} id={'install-' + id}>
                        {open && <ModuleDetail id={id} openSetup={() => changeTab(true)} />}
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ))}
        </>}
      </div>
    </section>
  );
}
