'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LIBS, type Lib } from '../data';
import { ecosystemOf } from '../libraryOrigins';
import { destinations, docsLink, matchesFor, packageLinks, rootPackage, slug, type AskMode, type RecordSummary } from '../askIndex';
import { loadFallbackGraph, type GraphData, type GraphPackage } from '../api/graph';
import { LibraryMark } from './LibraryMark';
import { AceCode } from './AceCode';

export const modes = [
  ['chat', 'Ask AI', 'fa-regular fa-comment'],
  ['find', 'Find libraries', 'fa-solid fa-cubes'],
  ['docs', 'Search docs', 'fa-solid fa-book-open'],
  ['connections', 'Connections', 'fa-solid fa-diagram-project'],
  ['security', 'Security', 'fa-solid fa-shield-halved'],
  ['examples', 'Code examples', 'fa-solid fa-code'],
] as const;

export type OpenTool = (mode: AskMode, lib?: Lib, query?: string) => void;

type Props = {
  library?: Lib;
  open: OpenTool;
  graph?: GraphData | null;
};

export function useGraph() {
  const [graph, setGraph] = useState<GraphData | null>();
  useEffect(() => {
    let active = true;
    void loadFallbackGraph().then(data => {
      if (active) setGraph(data && Array.isArray(data.packages) && Array.isArray(data.edges) ? data : null);
    });
    return () => { active = false; };
  }, []);
  return graph;
}

const libraryOf = (pkg: GraphPackage) => LIBS.find(lib => lib.id === slug(pkg.library));
const shortPath = (path: string) => path.replace(/^goported\.com\//, '');
const graphUrl = (pkg: GraphPackage) => '/explore?package=' + encodeURIComponent(pkg.importPath);

function PackageState({ graph }: Pick<Props, 'graph'>) {
  return <p role="status">{graph === undefined ? 'Loading the package graph…' :
    <>Package data is unavailable. <Link href="/explore">Open Explore</Link> to try again.</>}</p>;
}

function LinkMap({ pkg, graph, choose, compact = false }: {
  pkg: GraphPackage; graph: GraphData; choose: (item: GraphPackage) => void; compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const links = packageLinks(graph, pkg);
  const lib = libraryOf(pkg);
  const limit = compact ? 3 : 8;
  const entries = expanded ? links : links.slice(0, limit);
  return (
    <div className="ask-network">
      <div className="ask-node">
        <LibraryMark id={slug(pkg.library)} origin={lib ? ecosystemOf(lib) : ''} />
        <div>
          <h3>{shortPath(pkg.importPath)}</h3>
          <small>{pkg.symbolCount.toLocaleString('en-US')} symbols · {links.length} connected {links.length === 1 ? 'package' : 'packages'}</small>
        </div>
        <Link href={docsLink(pkg.library, pkg.importPath)}>API ↗</Link>
      </div>
      {!links.length && <p>No direct connections in this graph snapshot.</p>}
      {entries.map(({ pkg: item, label }) => (
        <button className="ask-edge" key={item.id} type="button" onClick={() => choose(item)}>
          <span>{shortPath(item.importPath)}</span>
          <small>{label}</small><i aria-hidden="true" className="fa-solid fa-angle-right" />
        </button>
      ))}
      <div className="ask-route-actions">
        <Link href={graphUrl(pkg)}><i className="fa-solid fa-diagram-project" aria-hidden="true" /> Open in Explore ↗</Link>
        {links.length > limit && (compact ?
          <button type="button" onClick={() => choose(pkg)}>See all {links.length}</button> :
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show fewer' : 'See all ' + links.length}</button>)}
      </div>
    </div>
  );
}

export function Spotlight({ graph, library, open }: Props) {
  const [sample, setSample] = useState(0);
  const id = library?.id || ['express', 'minimatch', 'react', 'algebra'][sample];
  const pkg = graph && rootPackage(graph, id);
  return (
    <section className="ask-spotlight" aria-label="Package connections">
      <div className="ask-section-title">
        <h2>Package connections</h2>
        {!library && <button type="button" className="answer-action" aria-label="Show another package"
          onClick={() => setSample((sample + 1) % 4)}><i className="fa-solid fa-rotate" aria-hidden="true" /></button>}
      </div>
      {graph && pkg ? <LinkMap key={pkg.id} graph={graph} pkg={pkg} compact
        choose={item => open('connections', libraryOf(item), item.importPath)} /> :
        <PackageState graph={graph} />}
    </section>
  );
}

function Query({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (q: string) => void; placeholder: string;
}) {
  return (
    <div className="answer-form">
      <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
      <input type="search" aria-label={label} value={value} maxLength={160} placeholder={placeholder}
        onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onChange(''); }} />
      {value && <button type="button" aria-label="Clear search" className="answer-clear" onClick={() => onChange('')}>
        <i className="fa-solid fa-xmark" aria-hidden="true" /></button>}
    </div>
  );
}

export function LibraryRoutes({ library }: { library: Lib }) {
  const base = '/lib/' + library.id;
  return <nav className="ask-library-links" aria-label={library.name + ' pages'}>
    <Link href={base}>{library.name}</Link>
    <Link href={base + '#api'}>API</Link>
    <Link href={base + '#examples'}>Playground</Link>
    <Link href={base + '#parity'}>Parity</Link>
    <Link href={'/explore?library=' + encodeURIComponent(library.id)}>Graph</Link>
  </nav>;
}

function Packages({ items, open }: { items: GraphPackage[]; open: OpenTool }) {
  const [limit, setLimit] = useState(8);
  return (
    <div className="ask-packages">
      {items.slice(0, limit).map(pkg => <div key={pkg.id}>
        <Link href={docsLink(pkg.library, pkg.importPath)}>{shortPath(pkg.importPath)}</Link>
        <small>{pkg.symbolCount} symbols</small>
        <button type="button" className="answer-action" aria-label={'Connections for ' + pkg.importPath}
          onClick={() => open('connections', libraryOf(pkg), pkg.importPath)}>
          <i aria-hidden="true" className="fa-solid fa-diagram-project" /> Graph
        </button>
      </div>)}
      {items.length > limit && <button type="button" className="answer-action" onClick={() => setLimit(limit + 20)}>More packages</button>}
    </div>
  );
}

function LibrarySearch({ graph, library, open, initial }: Props & { initial: string }) {
  const [text, setText] = useState(initial);
  const [limit, setLimit] = useState(6);
  const q = text.toLowerCase().trim();
  const libs = matchesFor(q).filter(lib => !library || lib.id === library.id);
  const terms = q.split(/\s+/);
  const pkgs = graph?.packages.filter(p => (!library || slug(p.library) === library.id)
    && terms.every(term => (p.name + ' ' + p.importPath + ' ' + p.synopsis).toLowerCase().includes(term))) ?? [];
  return (
    <section className="ask-tool-body">
      <Query label="Find libraries and packages" placeholder="Search by task, library, or import path"
        value={text} onChange={q => { setText(q); setLimit(6); }} />
      <div className="ask-results-split">
        <section><h2>Libraries <small>{libs.length}</small></h2>
          {!libs.length && <p>No matching library. Try a language or a shorter phrase.</p>}
          {libs.slice(0, limit).map(lib => (
            <article key={lib.id} className="ask-library">
              <LibraryMark id={lib.id} origin={ecosystemOf(lib)} />
              <div>
                <h3><Link href={'/lib/' + lib.id}>{lib.name}</Link><small>{ecosystemOf(lib)}</small></h3>
                <p>{lib.tagline}</p>
                <div className="ask-route-actions">
                  <button onClick={() => open('connections', lib)}>Connections</button>
                  <button onClick={() => open('examples', lib)}>Code</button>
                  <button onClick={() => open('security', lib)}>Security</button>
                </div>
              </div>
            </article>
          ))}
          {libs.length > limit && <button className="answer-action" onClick={() => setLimit(limit + 12)}>More libraries</button>}
        </section>
        <section><h2>Packages <small>{graph ? pkgs.length : '…'}</small></h2>
          {!graph ? <PackageState graph={graph} /> : !pkgs.length ? <p>No matching packages.</p> :
            <Packages key={q} items={pkgs} open={open} />}
        </section>
      </div>
    </section>
  );
}

function Connections({ graph, library, initial, open }: Props & { initial: string }) {
  const exact = graph?.packages.find(p => p.importPath === initial || shortPath(p.importPath) === initial);
  const [query, setQuery] = useState<string>();
  if (!graph) return <PackageState graph={graph} />;
  const pkg = exact || rootPackage(graph, library?.id || 'express');
  const value = query ?? (exact ? '' : initial);
  const filter = value.trim().toLowerCase();
  const found = graph.packages.filter(p => (p.importPath + ' ' + p.name).toLowerCase().includes(filter));
  return <section className="ask-tool-body">
    <Query label="Find a graph package" placeholder="Choose a package by name or path" value={value} onChange={setQuery} />
    {filter ? found.length ? <Packages key={filter} items={found} open={(...args) => { setQuery(''); open(...args); }} /> : <p>No matching package.</p> :
      pkg && <div className="ask-results-split">
        <LinkMap key={pkg.id} graph={graph} pkg={pkg} choose={item => open('connections', libraryOf(item), item.importPath)} />
        <section className="ask-package-notes">
          <h2>About the package</h2>
          <code>{pkg.importPath}</code>
          <p>{pkg.synopsis || libraryOf(pkg)?.tagline}</p>
          <h3>Reading the graph</h3>
          <p>Imports and references show direction. A shared upstream or a shared library indicates a relationship without implying an import.</p>
          {libraryOf(pkg) && <LibraryRoutes library={libraryOf(pkg)!} />}
        </section>
      </div>}
  </section>;
}

function Records({ library, records, open }: Props & { records: RecordSummary[] }) {
  const shown = records.filter(item => !library || slug(item.library) === library.id);
  return <section className="ask-tool-body ask-records">
    <div className="ask-section-title">
      <h2>{library?.name ?? 'Go port'} findings <small>{shown.length}</small></h2>
      <Link href="/security">Security page ↗</Link>
    </div>
    <p>From the published GoPorted test reports. Check the affected version range against your installed module.</p>
    {!shown.length && <p role="status">No matching report in this snapshot. This does not establish whether the library is safe.</p>}
    {shown.map(f => {
      const lib = LIBS.find(l => l.id === slug(f.library));
      const params = new URLSearchParams({ library: f.library, finding: f.id });
      return <article key={f.port + f.id}>
        <div className="ask-record-meta"><strong>{f.port}</strong><span>{f.severity}</span>
          <small>{f.status === 'unknown' ? 'Release status unverified' : f.status === 'fixed' && f.fixedIn ? 'Fixed in ' + f.fixedIn : f.status}</small>
        </div>
        <h3>{f.summary}</h3>
        <p>Affected versions <code>{f.affectedVersions}</code>{f.hasScopeNote && ' · See the scope correction in the report.'}</p>
        <div className="ask-route-actions">
          <Link href={'/security?' + params}>View recorded evidence ↗</Link>
          {!library && lib && <button type="button" onClick={() => open('security', lib)}>Only {lib.name}</button>}
        </div>
      </article>;
    })}
  </section>;
}

function Examples({ library, open, chat }: Props & { chat: boolean }) {
  const lib = library || LIBS[0];
  const [snippet, setSnippet] = useState('');
  useEffect(() => {
    let current = true;
    void import('../quickStarts').then(({ quickStarts }) => {
      if (current) setSnippet(quickStarts[lib.id] || lib.go_code);
    }).catch(() => { if (current) setSnippet(lib.go_code); });
    return () => { current = false; };
  }, [lib]);
  return <section className="ask-tool-body">
    <div className="ask-section-title"><h2>{lib.name} in Go</h2>
      <Link href={'/lib/' + lib.id + '#examples'}>Edit and run ↗</Link></div>
    <p>{lib.tagline}</p>
    {snippet && <AceCode language={lib.tool ? 'sh' : 'golang'} text={snippet} label={lib.tool ? 'Shell' : 'Go'} />}
    <div className="ask-route-actions">
      {chat && <button onClick={() => open('chat', lib, 'Help me adapt the ' + lib.name + ' example to ')}>Adapt this example</button>}
      <Link href={'/lib/' + lib.id + '#api'}>Read API reference</Link>
    </div>
  </section>;
}

export function SiteLinks({ query = '', library }: { query?: string; library?: Lib }) {
  const matches = destinations.filter(([, , , terms]) => new RegExp('\\b(' + terms + ')\\b', 'i').test(query));
  return <section className="ask-tool-body">
    <h2>{query ? 'Matching pages' : 'Go to a page'}</h2>
    {library && <LibraryRoutes library={library} />}
    <div className="ask-site-links">
      {(matches.length ? matches : destinations).map(([title, href, icon]) => (
        href.startsWith('https://') ?
          <a href={href} key={href} target="_blank" rel="noopener noreferrer"><i aria-hidden="true" className={'fa-solid fa-' + icon} />{title} ↗</a> :
          <Link href={href} key={href}><i aria-hidden="true" className={'fa-solid fa-' + icon} />{title}</Link>
      ))}
    </div>
  </section>;
}

export function AskTools(props: Props & { mode: AskMode; initial: string; chat: boolean; records: RecordSummary[] }) {
  switch (props.mode) {
    case 'find': return <LibrarySearch {...props} />;
    case 'connections': return <Connections {...props} />;
    case 'security': return <Records {...props} />;
    case 'examples': return <Examples {...props} />;
    case 'navigate': return <SiteLinks library={props.library} query={props.initial} />;
    default: return null;
  }
}
