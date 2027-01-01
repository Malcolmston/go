'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ghrepo } from 'go-ui';
import { getReleases, type Release } from '../../ui/src/versions';
import { LIBS } from '../data';
import { StatusMarkdown } from './StatusMarkdown';

const modules = [
  ...LIBS.filter(lib => !lib.inRepo).map(lib => ({
    id: lib.id, name: lib.name, repo: ghrepo(lib), url: lib.repo, source: lib.source || 'Node.js',
  })),
  { id: '', name: 'malcolmston/go', repo: 'go', url: 'https://github.com/malcolmston/go', source: 'Collection' },
];
const sources = [...new Set(modules.map(lib => lib.source))].sort();

type ReleaseModule = typeof modules[number];

function ReleaseRow({ lib }: { lib: ReleaseModule }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Release[] | 'idle' | 'loading' | 'error'>('idle');

  async function load() {
    setState('loading');
    try {
      setState(await getReleases(lib.repo, true));
    } catch {
      setState('error');
    }
  }

  const panelId = 'history-' + lib.repo;
  return (
    <article className="rel-lib">
      <div className="rel-line">
        <h3>{lib.id ? <Link href={'/lib/' + lib.id} prefetch={false}>{lib.name}</Link> : lib.name}</h3>
        <span>{lib.source}</span>
        <a href={lib.url + '/blob/main/CHANGELOG.md'} target="_blank" rel="noopener noreferrer" aria-label={lib.name + ' changelog'}>Changelog ↗</a>
        <button className="release-load" type="button" aria-expanded={open} aria-controls={panelId}
          aria-label={(open ? 'Hide' : 'Load') + ' release history for ' + lib.name}
          onClick={() => {
            setOpen(!open);
            if (state === 'idle') void load();
          }}>
          {open ? 'Hide history' : 'View history'} <span aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
      </div>
      <div id={panelId} hidden={!open} className="rel-items">
        {state === 'loading' && <p role="status">Loading releases…</p>}
        {state === 'error' && (
          <p role="alert">Couldn&apos;t load releases right now. <button type="button" onClick={load}>Try again</button> or{' '}
            <a href={lib.url + '/releases'} target="_blank" rel="noopener noreferrer">view releases on GitHub ↗</a>.
          </p>
        )}
        {Array.isArray(state) && !state.length && <p role="status">No releases yet.</p>}
        {Array.isArray(state) && state.map((rel, index) => (
          <details key={rel.id} open={index === 0}>
            <summary>
              <code>{rel.tag_name}</code>
              {!index && <strong>Latest</strong>}
              {rel.published_at && <time dateTime={rel.published_at}>{rel.published_at.slice(0, 10)}</time>}
            </summary>
            {rel.body.trim() ? <StatusMarkdown text={rel.body} /> : <p>No release notes.</p>}
            <a href={rel.html_url || lib.url + '/releases'} target="_blank" rel="noopener noreferrer">Open release on GitHub ↗</a>
          </details>
        ))}
      </div>
    </article>
  );
}

export function Releases() {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('collection');
  const term = query.trim().toLowerCase();
  const shown = modules.filter(lib =>
    (!source || lib.source === source) && [lib.name, lib.url, lib.id].some(value => value.toLowerCase().includes(term))
  );
  if (sort !== 'collection') {
    shown.sort((a, b) => a.name.localeCompare(b.name, 'en') * (sort === 'name' ? 1 : -1));
  }

  return (
    <section className="view active status-page" id="view-releases">
      <header className="portal-page-head">
        <h1>Releases &amp; changelogs</h1>
        <p className="lead">Choose a module to load recent tags, dates and release notes from GitHub. Each module follows its own release schedule.</p>
        <div className="status-links">
          <a href="https://github.com/malcolmston/go/blob/main/CHANGELOG.md" target="_blank" rel="noopener noreferrer">Collection changelog ↗</a>
          <Link href="/security">Security findings →</Link>
        </div>
      </header>
      <h2 className="sr-only">Releases by module</h2>
      <div className="status-filters">
        <label>Find a module
          <input type="search" value={query} placeholder="Module or repository name" onChange={e => setQuery(e.target.value)} />
        </label>
        <label>Original ecosystem
          <select value={source} onChange={e => setSource(e.target.value)}>
            <option value="">All ecosystems</option>
            {sources.map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>Sort
          <select value={sort} onChange={e => setSort(e.target.value)}>
            <option value="collection">Collection order</option>
            <option value="name">Name A–Z</option>
            <option value="reverse">Name Z–A</option>
          </select>
        </label>
      </div>
      <div className="status-results">
        <span role="status">{shown.length} of {modules.length} repositories</span>
        {(source || query) && <button type="button" onClick={() => { setQuery(''); setSource(''); }}>Clear filters</button>}
      </div>
      {!shown.length && <p className="status-empty">No repositories match these filters.</p>}
      <div id="rellist">
        {shown.map(lib => <ReleaseRow key={lib.repo} lib={lib} />)}
      </div>
    </section>
  );
}
