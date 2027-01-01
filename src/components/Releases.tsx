'use client';

import { useState, useId } from 'react';
import Link from 'next/link';
import { ghrepo } from 'go-ui';
import { getReleases, type Release } from '../../ui/src/versions';
import { groupByOrigin } from '../libraryOrigins';
import { LibraryMark } from './LibraryMark';
import { LIBS } from '../data';
import { EcosystemIcon, ecosystemOf } from './EcosystemIcon';
import { Chevron, ReleaseMenu } from './ReleaseMenu';
import { StatusMarkdown } from './StatusMarkdown';

const modules = [
  ...LIBS.filter(lib => !lib.inRepo).map(lib => ({
    id: lib.id, name: lib.name, repo: ghrepo(lib), url: lib.repo, source: ecosystemOf(lib),
  })),
  { id: '', name: 'malcolmston/go', repo: 'go', url: 'https://github.com/malcolmston/go', source: 'Collection' },
];
const sources = [
  { value: '', label: 'All ecosystems', count: modules.length },
  ...[...new Set(modules.map(lib => lib.source))].sort().map(source => ({
    value: source, label: source, count: modules.filter(lib => lib.source === source).length,
  })),
];
const orders = [
  { value: 'collection', label: 'Collection order' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'reverse', label: 'Name Z–A' },
];

type ReleaseModule = typeof modules[number];

function ReleaseNotes({ release, latest, repo }: { release: Release; latest: boolean; repo: string }) {
  const [expanded, setExpanded] = useState(latest);
  const id = useId();
  return (
    <div className="release-version">
      <button type="button" className="release-toggle" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(!expanded)}>
        <code>{release.tag_name}</code>
        {latest && <strong>Latest</strong>}
        {release.published_at && <time dateTime={release.published_at}>{release.published_at.slice(0, 10)}</time>}
        <Chevron />
      </button>
      <div hidden={!expanded} id={id}>
        {expanded && (release.body.trim() ? <StatusMarkdown text={release.body} /> : <p>No release notes.</p>)}
        <a href={release.html_url || repo + '/releases'} target="_blank" rel="noopener noreferrer">Open release on GitHub ↗</a>
      </div>
    </div>
  );
}

function ReleaseRow({ lib }: { lib: ReleaseModule }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Release[] | 'idle' | 'loading' | 'error'>('idle');

  async function load() {
    setState('loading');
    try {
      // Allow the public GitHub fallback only after this history was requested.
      setState(await getReleases(lib.repo));
    } catch {
      setState('error');
    }
  }

  const panelId = 'history-' + lib.repo;
  return (
    <article className="rel-lib">
      <div className="rel-line">
        <h3><LibraryMark id={lib.id} origin={lib.source} />{lib.id ? <Link href={'/lib/' + lib.id} prefetch={false}>{lib.name}</Link> : lib.name}</h3>
        <span className="eco-name"><EcosystemIcon name={lib.source} />{lib.source}</span>
        <a href={lib.url + '/blob/main/CHANGELOG.md'} target="_blank" rel="noopener noreferrer" aria-label={lib.name + ' changelog'}>Changelog ↗</a>
        <button className="release-load" type="button" aria-expanded={open} aria-controls={panelId}
          aria-label={(open ? 'Hide' : 'Load') + ' release history for ' + lib.name}
          onClick={() => {
            setOpen(!open);
            if (state === 'idle') void load();
          }}>
          {open ? 'Hide history' : 'View history'} <Chevron />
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
          <ReleaseNotes key={rel.id} release={rel} latest={index === 0} repo={lib.url} />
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
        <p className="lead">Choose a module to load recent tags, dates and release notes from GitHub. Browse installable module versions in the <Link href="/repository#modules">Go Repository</Link>.</p>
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
        <ReleaseMenu ecosystem label="Original ecosystem" value={source} options={sources} onChange={setSource} />
        <ReleaseMenu label="Sort" value={sort} options={orders} onChange={setSort} />
      </div>
      <div className="status-results">
        <span role="status">{shown.length} of {modules.length} repositories</span>
        {(source || query || sort !== 'collection') && (
          <button type="button" onClick={() => { setQuery(''); setSource(''); setSort('collection'); }}>Clear filters</button>
        )}
      </div>
      {!shown.length && <p className="status-empty">No repositories match these filters.</p>}
      <div id="rellist">
        {sort === 'collection' && !source ? groupByOrigin(shown, lib => lib.source).map(([origin, group]) => (
          <section key={origin} aria-label={origin + ' releases'}>
            <h2 className="origin-title"><EcosystemIcon name={origin} />{origin}<span>{group.length}</span></h2>
            {group.map(lib => <ReleaseRow key={lib.repo} lib={lib} />)}
          </section>
        )) : shown.map(lib => <ReleaseRow key={lib.repo} lib={lib} />)}
      </div>
    </section>
  );
}
