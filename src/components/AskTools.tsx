'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { LIBS, type Lib } from '../data';
import { ecosystemOf } from '../libraryOrigins';
import { gitPage, repositoryPage } from '../services';
import { destinations, docsLink, matchesFor, rootPackage, slug, type AskMode, type RecordSummary } from '../askIndex';
import { loadFallbackGraph, type GraphData, type GraphPackage } from '../api/graph';
import { LibraryMark } from './LibraryMark';
import { traceConnections } from '../askConnections';
import { summarizeCatalog } from '../askStats';
import { AskChart } from './AskChart';
import { AskGraph } from './AskGraph';
import { AskImports } from './AskImports';
import type { GraphOptions } from '../askConversation';
import { RepositoryLookup } from './AskRepository';
import { AceCode } from './AceCode';

export type OpenTool = (mode: AskMode, lib?: Lib, query?: string, graphOptions?: GraphOptions) => void;

type Props = {
  library?: Lib;
  open: OpenTool;
  graph?: GraphData | null;
  graphOptions?: GraphOptions;
};

export function useGraph(enabled = true) {
  const [graph, setGraph] = useState<GraphData | null>();
  useEffect(() => {
    if (!enabled || graph !== undefined) return;
    let active = true;
    void loadFallbackGraph().then(data => {
      if (active) setGraph(data && Array.isArray(data.packages) && Array.isArray(data.edges) ? data : null);
    });
    return () => { active = false; };
  }, [enabled, graph]);
  return graph;
}

const libraryOf = (pkg: GraphPackage) => LIBS.find(lib => lib.id === slug(pkg.library));
const shortPath = (path: string) => path.replace(/^goported\.com\//, '');

function PackageState({ graph }: Pick<Props, 'graph'>) {
  return <p role="status">{graph === undefined ? 'Loading the package graph…' :
    <>Package data is unavailable. <Link href="/explore">Open Explore</Link> to try again.</>}</p>;
}

function LinkMap({ pkg, graph, open, target, graphOptions }: {
  pkg: GraphPackage; graph: GraphData; open: OpenTool; target?: string; graphOptions?: GraphOptions;
}) {
  const output = useMemo(() => traceConnections(graph, pkg.importPath, target), [graph, pkg, target]);
  const explore = (path: string) => open('connections', LIBS.find(lib => lib.id === slug(path.split('/')[1])), path);
  const lib = libraryOf(pkg);
  const direction = graphOptions?.view === 'importers' ? 'importers' : 'imports';
  if (!target && graphOptions?.format === 'table') {
    return <AskImports graph={graph} pkg={pkg} view={direction} onExplore={explore}
      onGraph={() => open('connections', lib, pkg.importPath, { view: direction, format: 'graph' })} />;
  }
  return <>
    <AskGraph output={output} onExplore={explore} graph={graph} initialView={graphOptions?.view} />
    {lib && !target && <div className="ask-route-actions">
      <button type="button" onClick={() => open('connections', lib, pkg.importPath, { view: 'imports', format: 'table' })}>
        List imports
      </button>
      <button type="button" onClick={() => open('connections', lib, pkg.importPath, { view: 'importers', format: 'table' })}>
        Who imports this?
      </button>
      <button type="button" onClick={() => open('repository', lib)}>Repository</button>
      <button type="button" onClick={() => open('examples', lib)}>Example</button>
    </div>}
  </>;
}

function Chart({ graph, initial }: { graph?: GraphData | null; initial: string }) {
  if (!graph) return <PackageState graph={graph} />;
  const q = initial.trim().toLowerCase();
  const match = q.match(/^(libraries|packages|(?:api )?symbols)(?: by (ecosystem|library))?$/);
  if (q && !match) return <p>Try <code>/chart libraries by ecosystem</code>, <code>/chart packages</code> or <code>/chart symbols</code>.</p>;
  const metric = match?.[1].endsWith('symbols') ? 'symbols' : match?.[1] === 'packages' ? 'packages' : 'libraries';
  return <AskChart output={summarizeCatalog({
    metric, groupBy: match?.[2] === 'ecosystem' || metric === 'libraries' ? 'ecosystem' : 'library',
  }, graph.libraries)} />;
}

function Packages({ items, open }: { items: GraphPackage[]; open: OpenTool }) {
  const [limit, setLimit] = useState(5);
  return (
    <div className="ask-packages">
      {items.slice(0, limit).map(pkg => <div key={pkg.id}>
        <Link href={docsLink(pkg.library, pkg.importPath)}>{shortPath(pkg.importPath)}</Link>
        <small>{pkg.symbolCount} {pkg.symbolCount === 1 ? 'symbol' : 'symbols'}</small>
        <button type="button" className="answer-action" aria-label={'Connections for ' + pkg.importPath}
          onClick={() => open('connections', libraryOf(pkg), pkg.importPath)}>
          <i aria-hidden="true" className="fa-solid fa-diagram-project" /> Graph
        </button>
      </div>)}
      {items.length > limit && <button type="button" className="answer-action" onClick={() => setLimit(limit + 10)}>More packages</button>}
    </div>
  );
}

function LibrarySearch({ graph, library, open, initial }: Props & { initial: string }) {
  const [limit, setLimit] = useState(3);
  const q = initial.toLowerCase().trim();
  const libs = useMemo(() => matchesFor(q).filter(lib => !library || lib.id === library.id), [q, library]);
  const pkgs = useMemo(() => {
    const terms = q.split(/\s+/);
    return graph?.packages.filter(p => {
      if (library && slug(p.library) !== library.id) return false;
      const text = (p.name + ' ' + p.importPath + ' ' + p.synopsis).toLowerCase();
      return terms.every(term => text.includes(term));
    }) ?? [];
  }, [q, library, graph]);
  return (
    <div className="ask-tool-body">
      <div className="ask-results-split">
        {!!libs.length && <div>
          <strong>{libs.length === 1 ? '1 library' : libs.length + ' libraries'}</strong>
          {libs.slice(0, limit).map(lib => (
            <article key={lib.id} className="ask-library">
              <LibraryMark id={lib.id} origin={ecosystemOf(lib)} />
              <div>
                <strong><Link href={'/lib/' + lib.id}>{lib.name}</Link></strong> <small>{ecosystemOf(lib)}</small>
                <p>{lib.tagline}</p>
                <div className="ask-route-actions">
                  <button type="button" onClick={() => open('repository', lib)}>Repository</button>
                  <button type="button" onClick={() => open('connections', lib)}>Connections</button>
                  <button type="button" onClick={() => open('examples', lib)}>Example</button>
                  <button type="button" onClick={() => open('security', lib)}>Security</button>
                </div>
              </div>
            </article>
          ))}
          {libs.length > limit && <button type="button" className="answer-action" onClick={() => setLimit(limit + 5)}>More libraries</button>}
        </div>}
        {!graph ? <PackageState graph={graph} /> : !!pkgs.length && <div>
          <strong>{pkgs.length === 1 ? '1 package' : pkgs.length + ' packages'}</strong>
          <Packages key={q} items={pkgs} open={open} />
        </div>}
      </div>
      {!libs.length && !pkgs.length && !!graph &&
        <p>No matches. Try a library name, import path or shorter phrase.</p>}
    </div>
  );
}

function ChooseLibrary({ mode, open, initial }: {
  mode: 'examples' | 'connections' | 'repository'; open: OpenTool; initial: string;
}) {
  const matches = matchesFor(initial).slice(0, 4);
  return <div className="ask-tool-body">
    <p>{matches.length ? 'Which library should I use?' : 'No match. Try a library name or import path.'}</p>
    <div className="ask-route-actions">
      {matches.map(lib => <button key={lib.id} type="button" onClick={() => open(mode, lib)}>{lib.name}</button>)}
      <button type="button" onClick={() => open('find')}>Browse libraries</button>
    </div>
  </div>;
}

function Connections({ graph, library, initial, open, graphOptions }: Props & { initial: string }) {
  if (!library && !initial.trim()) return <ChooseLibrary mode="connections" initial="" open={open} />;
  if (!graph) return <PackageState graph={graph} />;
  const [q, target] = initial.trim().toLowerCase().split(/\s*(?:->|→|\s+to\s+)\s*/, 2);
  const exact = graph.packages.find(p => p.importPath.toLowerCase() === q || shortPath(p.importPath).toLowerCase() === q);
  const root = library && (!q || [library.name, library.id, library.pkg].some(value => value.toLowerCase() === q))
    ? rootPackage(graph, library.id) : undefined;
  // Some modules (for example D3) expose several packages but no root
  // import. Let the reader choose the package instead of guessing one.
  const pkg = exact || (root && graph.packages.filter(p => slug(p.library) === library?.id).length === 1 ? root : undefined);
  if (pkg) return <LinkMap key={pkg.id} graph={graph} pkg={pkg} open={open} target={target} graphOptions={graphOptions} />;
  const found = graph.packages.filter(p => (!library || slug(p.library) === library.id) &&
    (p.importPath + ' ' + p.name).toLowerCase().includes(q));
  return <div className="ask-tool-body">
    {found.length ? <>
      {root && !exact && <p>Choose a package to inspect its connections.</p>}
      <Packages key={q} items={found} open={open} />
    </> :
      <p>No matching package in the graph. <Link href="/explore">Browse Explore</Link></p>}
  </div>;
}

function Records({ library, records, open, initial }: Props & { records: RecordSummary[]; initial: string }) {
  const [limit, setLimit] = useState(3);
  const query = initial.toLowerCase().trim();
  const shown = records.filter(item => library ? slug(item.library) === library.id :
    !query || [item.library, item.port, item.id].some(value => value.toLowerCase().includes(query)));
  return <div className="ask-tool-body ask-records">
    <div className="ask-section-title">
      <strong>{shown.length} published {shown.length === 1 ? 'report' : 'reports'}{library && ' for ' + library.name}</strong>
      <Link href="/security">All reports</Link>
    </div>
    {!shown.length && <p>These reports can’t confirm whether your version is safe.</p>}
    {shown.slice(0, limit).map(f => {
      const lib = LIBS.find(l => l.id === slug(f.library));
      const params = new URLSearchParams({ library: f.library, finding: f.id });
      return <article key={f.port + f.id}>
        <div className="ask-record-meta"><strong>{f.port}</strong><span>{f.severity}</span>
          <small>{f.status === 'unknown' ? 'Release status unverified' : f.status === 'fixed' && f.fixedIn ? 'Fixed in ' + f.fixedIn : f.status}</small>
        </div>
        <strong>{f.summary}</strong>
        <p>Affected versions <code>{f.affectedVersions}</code>{f.hasScopeNote && ' · See the scope correction in the report.'}</p>
        <div className="ask-route-actions">
          <Link href={'/security?' + params}>View recorded evidence</Link>
          {!library && lib && <button type="button" onClick={() => open('security', lib)}>Only {lib.name}</button>}
        </div>
      </article>;
    })}
    {shown.length > limit && <button type="button" className="answer-action" onClick={() => setLimit(limit + 5)}>More reports</button>}
  </div>;
}

function Examples({ library: lib, open, chat }: Props & { library: Lib; chat: boolean }) {
  const [snippet, setSnippet] = useState('');
  useEffect(() => {
    let current = true;
    void import('../quickStarts').then(({ quickStarts }) => {
      if (current) setSnippet(quickStarts[lib.id] || lib.go_code);
    }).catch(() => { if (current) setSnippet(lib.go_code); });
    return () => { current = false; };
  }, [lib]);
  return <div className="ask-tool-body">
    <p><strong>{lib.name}</strong> · {lib.tagline}</p>
    {snippet ? <AceCode language={lib.tool ? 'sh' : 'golang'} text={snippet} label={lib.tool ? 'Shell' : 'Go'} /> :
      <p role="status">Loading example…</p>}
    <div className="ask-route-actions">
      <Link href={'/lib/' + lib.id + '#examples'}>{lib.tool ? 'CLI examples' : 'Edit and run'}</Link>
      {chat && <button type="button" onClick={() => open('chat', lib, 'Help me adapt the ' + lib.name + ' example to ')}>Adapt this example</button>}
      <Link href={'/lib/' + lib.id + '#api'}>API reference</Link>
    </div>
  </div>;
}

function SiteLinks({ query, library }: { query: string; library?: Lib }) {
  const matches = destinations.filter(([, , , terms]) => new RegExp('\\b(' + terms + ')\\b', 'i').test(query));
  const links = matches.length || library ? matches : destinations;
  const base = library ? '/lib/' + library.id : '';
  return <div className="ask-tool-body">
    <div className="ask-site-links">
      {library && !matches.length && <>
        <Link href={base}>{library.name}</Link>
        <Link href={base + '#api'}>API reference</Link>
        <Link href={base + '#examples'}>Examples</Link>
        <Link href={gitPage(library.id)}>Git</Link>
        <Link href={repositoryPage(library.id)}>Go Repository</Link>
      </>}
      {links.map(([title, href, icon]) => {
        let url: string = href;
        if (library) {
          if (href === '/git') url = gitPage(library.id);
          if (href === '/repository') url = repositoryPage(library.id);
          if (href === '/parity') url = base + '#parity';
          if (href === '/explore' || href === '/security') url += '?library=' + encodeURIComponent(library.id);
        }
        return <Link href={url} key={href}><i aria-hidden="true" className={'fa-solid fa-' + icon} />{title}</Link>;
      })}
    </div>
  </div>;
}

export function AskTools(props: Props & { mode: AskMode; initial: string; chat: boolean; records: RecordSummary[] }) {
  switch (props.mode) {
    case 'repository': return props.library ? <RepositoryLookup library={props.library} graph={props.graph} /> :
      <ChooseLibrary mode="repository" initial={props.initial} open={props.open} />;
    case 'chart': return <Chart graph={props.graph} initial={props.initial} />;
    case 'find': return <LibrarySearch {...props} />;
    case 'connections': return <Connections {...props} />;
    case 'security': return <Records {...props} />;
    case 'examples': return props.library ? <Examples key={props.library.id} {...props} library={props.library} /> :
      <ChooseLibrary mode="examples" initial={props.initial} open={props.open} />;
    case 'navigate': return <SiteLinks library={props.library} query={props.initial} />;
    default: return null;
  }
}
