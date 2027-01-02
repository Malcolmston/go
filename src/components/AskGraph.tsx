'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ownerNote, packageNeighborhood, type ConnectionView } from '../askConnections';
import type { GraphData } from '../api/graph';
import { docsLink, slug } from '../askIndex';
import { LIBS } from '../data';
import styles from './AskGraph.module.css';

const relations = {
  import: ['Imports', 'Imported by'],
  reference: ['References', 'Referenced by'],
  'shared-upstream': ['Shared upstream owner', 'Shared upstream owner'],
  'same-library': ['Same library', 'Same library'],
};

type Package = Record<string, unknown> & { library: string; package: string };
type Edge = Package & { kind: keyof typeof relations; direction: 'in' | 'out' };
const modules = new Map(LIBS.map(lib => [lib.id, lib.pkg]));

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Ignore URLs, display labels and markup supplied by tool results. Only build
// local links for well-formed paths within their declared catalog module.
function isPackage(value: unknown): value is Package {
  if (!record(value) || typeof value.library !== 'string' || typeof value.package !== 'string') return false;
  const root = modules.get(slug(value.library));
  const path = value.package;
  return !!root && path.length <= 256 && (path === root ||
    (path.startsWith(root + '/') && path.slice(root.length + 1).split('/').every(part => /^[\w-][\w.-]*$/.test(part))));
}

function isEdge(value: unknown): value is Edge {
  return isPackage(value) && typeof value.kind === 'string' &&
    Object.hasOwn(relations, value.kind) && (value.direction === 'in' || value.direction === 'out');
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const short = (pkg: Package) => pkg.package.replace(/^goported\.com\//, '');

type Explore = (path: string) => void;

function Node({ pkg, edge, onExplore }: { pkg: Package; edge?: Edge; onExplore?: Explore }) {
  const label = <>
    {edge && <span>{relations[edge.kind][edge.direction === 'in' ? 1 : 0]}</span>}
    {' '}{short(pkg)}{' '}
    {!edge && count(pkg.symbolCount) && <small>{pkg.symbolCount.toLocaleString('en-US')} {pkg.symbolCount === 1 ? 'symbol' : 'symbols'}</small>}
  </>;
  const props = { className: styles.node, title: pkg.package, 'data-kind': edge?.kind };
  return edge && onExplore
    ? <button type="button" {...props} onClick={() => onExplore(pkg.package)}>{label}</button>
    : <Link {...props} href={docsLink(pkg.library, pkg.package)} prefetch={false}>{label}</Link>;
}

// Equal-height grid tracks keep every branch aligned if a long name wraps.
function Branches({ edges }: { edges: Edge[] }) {
  return <svg className={styles.branches} viewBox={'0 0 100 ' + edges.length * 50}
    aria-hidden="true" preserveAspectRatio="none">
    {edges.map((edge, i) => {
      const center = edges.length * 25;
      const y = i * 50 + 25;
      return <g key={edge.package} data-kind={edge.kind}>
        <path d={'M0 ' + center + ' C44 ' + center + ' 32 ' + y + ' 79 ' + y + ' H100'} />
        {(edge.kind === 'import' || edge.kind === 'reference') &&
          <path d={'M80 ' + (y - 4) + ' l' + (edge.direction === 'in' ? '-8 4 8 4' : '8 4 -8 4')} />}
      </g>;
    })}
  </svg>;
}

function Neighborhood({ root, onExplore }: { root: Package; onExplore?: Explore }) {
  const [expanded, setExpanded] = useState(false);
  const seen = new Set([root.package]);
  const edges = Array.isArray(root.neighbors)
    ? root.neighbors.slice(0, 10).filter(isEdge).filter(edge => !seen.has(edge.package) && seen.add(edge.package)) : [];
  const shown = expanded ? edges : edges.slice(0, 4);
  const counts = record(root.counts) ? root.counts : {};
  const total = count(counts.neighbors) ? Math.max(edges.length, counts.neighbors) : undefined;
  const hasArrows = shown.some(edge => edge.kind === 'import' || edge.kind === 'reference');
  const hasGroups = shown.some(edge => edge.kind === 'same-library' || edge.kind === 'shared-upstream');
  return <>
    <div className={styles.map}>
      <Node pkg={root} />
      {shown.length > 0 && <>
        <Branches edges={shown} />
        <div className={styles.leaves}>
          {shown.map(edge => <Node key={edge.package} pkg={edge} edge={edge} onExplore={onExplore} />)}
        </div>
      </>}
    </div>
    <div className={styles.stats}>
      {!shown.length ? <span>{total === 0 ? 'No direct connections in this snapshot.' : 'Neighbor details unavailable.'}</span> :
        <span>{total !== undefined && total > shown.length ? shown.length + ' of ' + total : shown.length}
          {total === 1 || (total === undefined && shown.length === 1) ? ' neighbor' : ' neighbors'}</span>}
      {count(counts.imports) && <span>{counts.imports} {counts.imports === 1 ? 'import' : 'imports'}</span>}
      {count(counts.importedBy) && <span>Imported by {counts.importedBy}</span>}
      {edges.length > 4 && <button type="button" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : 'Show ' + (edges.length - 4) + ' more'}</button>}
      {(hasArrows || hasGroups) && <div className={styles.key}>
        {hasArrows && <span>Arrows show import or reference direction.</span>}
        {hasGroups && <span>Dashed lines show shared groups.</span>}
      </div>}
    </div>
  </>;
}

const views: [ConnectionView, string][] = [
  ['imports', 'Imports'], ['importers', 'Imported by'], ['related', 'Related'], ['all', 'All'],
];
const emptyView = {
  imports: 'No direct imports of other indexed packages.',
  importers: 'No indexed packages directly import this package.',
  related: 'No other relationships in the package index.',
  all: 'No direct connections in this snapshot.',
};
const pageSize = 6;
const safeEdges = (edges: unknown[]) => edges.filter(isEdge);

function IndexedNeighborhood({ graph, root, onExplore, initialView }: {
  graph: GraphData; root: Package; onExplore?: Explore; initialView?: ConnectionView;
}) {
  const groups = useMemo(() => {
    const data = packageNeighborhood(graph, root.package);
    if (!data) return null;
    return {
      imports: safeEdges(data.imports), importers: safeEdges(data.importers),
      related: safeEdges(data.related), all: safeEdges(data.all),
    };
  }, [graph, root.package]);
  const [selected, setSelected] = useState(initialView);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  // A stale tool answer and a newer browser index may describe different packages.
  if (!groups) return <Neighborhood root={root} onExplore={onExplore} />;
  const view = selected ?? (groups.imports.length ? 'imports' : groups.importers.length ? 'importers'
    : groups.related.length ? 'related' : 'all');
  const edges = groups[view];
  const term = query.trim().toLowerCase();
  const matches = term ? edges.filter(edge => edge.package.toLowerCase().includes(term)) : edges;
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, lastPage);
  const offset = current * pageSize;
  const shown = matches.slice(offset, offset + pageSize);
  const internal = groups.imports.filter(edge => slug(edge.library) === slug(root.library)).length;
  const ownerNotes = new Set(shown.filter(edge => edge.kind === 'shared-upstream')
    .map(edge => ownerNote(root.library, edge.library)).filter(Boolean));
  return <>
    <div className={styles.filters} role="group" aria-label="Package relationships">
      {views.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id}
        onClick={() => { setSelected(id); setQuery(''); setPage(0); }}>
        {label} <span>{groups[id].length}</span>
      </button>)}
    </div>
    {edges.length > pageSize && <div className={styles.search}>
      <input type="search" aria-label="Filter connected packages" placeholder="Filter by package path"
        value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
    </div>}
    <div className={styles.map}>
      <Node pkg={root} />
      {shown.length > 0 ? <>
        <Branches edges={shown} />
        <div className={styles.leaves}>
          {shown.map(edge => <Node key={edge.package} pkg={edge} edge={edge} onExplore={onExplore} />)}
        </div>
      </> : <span role="status">{term ? 'No packages match this filter.' : emptyView[view]}</span>}
    </div>
    <div className={styles.stats}>
      {view === 'imports' && edges.length > 0 && <span>{internal} within this library · {edges.length - internal} in other libraries</span>}
      {edges.length > pageSize && <div className={styles.pager}>
        <span role="status">{matches.length > 0 ? (offset + 1) + '–' + (offset + shown.length) + ' of ' : ''}{matches.length} packages</span>
        {lastPage > 0 && <>
          <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>Previous</button>
          <button type="button" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next</button>
        </>}
      </div>}
      {view === 'related' && <span>These links indicate type references, library membership or shared ownership.</span>}
      {[...ownerNotes].map(note => <span key={note}>{note}</span>)}
      <div className={styles.scope}>Indexed GoPorted packages only. Go standard library and unindexed imports are excluded.</div>
    </div>
  </>;
}

function Route({ root, target }: { root: Package; target: Package }) {
  const path = Array.isArray(root.path) ? root.path.slice(0, 10) : [];
  // A malformed hop ends the visible route. Skipping it could falsely join
  // two unrelated packages across a gap.
  const edges: Edge[] = [];
  for (const hop of path) {
    if (!isEdge(hop)) break;
    edges.push(hop);
  }
  const same = root.package === target.package;
  const disconnected = root.path === null && root.hops === null;
  const partial = !same && !disconnected && (root.pathTruncated === true ||
    edges.at(-1)?.package !== target.package || (count(root.hops) && edges.length !== root.hops));
  return <>
    <div className={styles.route}>
      <Node pkg={root} />
      {!same && !disconnected && edges.map((edge, i) =>
        <div key={i} className={styles.step} data-kind={edge.kind}>
          <span aria-hidden="true">{edge.kind === 'import' || edge.kind === 'reference'
            ? edge.direction === 'in' ? '↑' : '↓' : '│'}</span>
          <Node pkg={edge} edge={edge} />
          {edge.kind === 'shared-upstream' &&
            <p>{ownerNote((edges[i - 1] ?? root).library, edge.library)}</p>}
        </div>)}
      {same && <span>Both names resolve to the same package.</span>}
      {!same && (disconnected || partial) && <>
        <span>{disconnected ? 'No path in this snapshot.' : 'Remaining path unavailable.'}</span>
        <Node pkg={target} />
      </>}
    </div>
    {!same && !disconnected && <div className={styles.stats}>
      {count(root.hops) && <span>{partial && edges.length + ' of '}{root.hops} {root.hops === 1 ? 'hop' : 'hops'}</span>}
      {edges.some(edge => edge.kind === 'import' || edge.kind === 'reference') &&
        <span>Arrows show import or reference direction.</span>}
    </div>}
  </>;
}

export function AskGraph({ output, onExplore, graph, initialView }: {
  output: unknown; onExplore?: Explore; graph?: GraphData | null; initialView?: ConnectionView;
}) {
  if (!record(output)) return null;
  if (output.found === false) {
    const options = Array.isArray(output.candidates) ? output.candidates.slice(0, 6).filter(isPackage) : [];
    return <div className={styles.options}>
      {options.length ? 'Matching packages' : 'Package graph unavailable.'}
      {options.map((pkg, i) => <Node key={i} pkg={pkg} />)}
      <Link href="/explore">Browse Explore</Link>
    </div>;
  }
  if (output.found !== true || !isPackage(output)) return null;
  const target = isPackage(output.target) ? output.target : null;
  if (!target && (output.target != null || output.path !== undefined)) return null;
  return <figure className={styles.graph}>
    <figcaption>
      <strong><i className="fa-solid fa-diagram-project" aria-hidden="true" /> {target ? 'Package path' : 'Package graph'}</strong>
      <Link href={'/explore?package=' + encodeURIComponent(output.package)}>Open in Explore</Link>
    </figcaption>
    {target ? <Route root={output} target={target} /> : graph ?
      <IndexedNeighborhood key={output.package + ':' + initialView} root={output} graph={graph}
        initialView={initialView} onExplore={onExplore} /> :
      <Neighborhood key={output.package} root={output} onExplore={onExplore} />}
  </figure>;
}
