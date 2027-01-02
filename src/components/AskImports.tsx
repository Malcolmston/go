'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { GraphData, GraphPackage } from '../api/graph';
import { packageNeighborhood } from '../askConnections';
import { docsLink, slug } from '../askIndex';
import { LIBS } from '../data';
import styles from './AskImports.module.css';

type Props = {
  pkg: GraphPackage;
  graph: GraphData;
  view: 'imports' | 'importers';
  onGraph: () => void;
  onExplore: (path: string) => void;
};

const pageSize = 6;
const libraries = new Map(LIBS.map(lib => [lib.id, lib]));

// Keep the source wording. Trim repetitive GoDoc prefixes and long examples.
function description(pkg: GraphPackage) {
  const text = (pkg.synopsis || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'No package summary available.';
  const prefix = 'Package ' + pkg.name + ' ';
  const body = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  const sentence = body.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
  const clipped = sentence.length > 130
    ? sentence.slice(0, 126).replace(/\s+\S*$/, '').replace(/[,;:]$/, '') + '…' : sentence;
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

export function AskImports(props: Props) {
  return <ImportList key={props.pkg.id + ':' + props.view} {...props} />;
}

function ImportList({ pkg, graph, view, onGraph, onExplore }: Props) {
  const [page, setPage] = useState(0);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const rows = useMemo(() => {
    const connections = packageNeighborhood(graph, pkg.importPath);
    if (!connections) return null;
    const packages = new Map(graph.packages.map(p => [p.importPath, p]));
    return connections[view].map(edge => packages.get(edge.package)).filter((p): p is GraphPackage => !!p);
  }, [graph, pkg.importPath, view]);
  if (!rows) return <p role="status">This package is unavailable in the current index.</p>;
  const library = libraries.get(slug(pkg.library));
  const title = library?.pkg === pkg.importPath ? library.name : pkg.importPath.replace(/^goported\.com\//, '');
  const direct = view === 'imports';
  const internal = rows.filter(p => slug(p.library) === slug(pkg.library)).length;
  const total = rows.length;
  const unit = total === 1 ? 'package' : 'packages';
  const start = Math.min(page, Math.max(0, Math.ceil(total / pageSize) - 1)) * pageSize;
  const paths = rows.map(p => p.importPath).join('\n');
  const copyPaths = async () => {
    try {
      await navigator.clipboard.writeText(paths);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  };
  const focus = <Link href={docsLink(pkg.library, pkg.importPath)} prefetch={false}>{title}</Link>;
  return <section className={styles.result} aria-label={direct ? 'Direct imports' : 'Direct importers'}>
    <div className={styles.summary}>
      {direct ? <>{focus} directly imports <strong>{total} indexed {unit}</strong>.</>
        : <><strong>{total} indexed {unit}</strong> {total === 1 ? 'imports' : 'import'} {focus} directly.</>}
      {total > 0 && <div>{internal} within this library · {total - internal} in other libraries</div>}
    </div>
    {total > 0 && <table aria-label={direct ? 'Imported packages' : 'Importing packages'}>
      <thead><tr><th scope="col">Import path</th><th scope="col">Package summary</th></tr></thead>
      <tbody>{rows.slice(start, start + pageSize).map(item => <tr key={item.id}>
        <th scope="row">
          <Link href={docsLink(item.library, item.importPath)} prefetch={false}>{item.importPath}</Link>
          <button type="button" aria-label={'Graph for ' + item.importPath} title="Explore this package"
            onClick={() => onExplore(item.importPath)}><i className="fa-solid fa-diagram-project" aria-hidden="true" /></button>
        </th>
        <td>{description(item)}</td>
      </tr>)}</tbody>
    </table>}
    {total > pageSize && <div className={styles.pager}>
      <span role="status">{start + 1}–{Math.min(total, start + pageSize)} of {total}</span>
      <button type="button" disabled={!start} onClick={() => setPage(start / pageSize - 1)}>Previous</button>
      <button type="button" disabled={start + pageSize >= total} onClick={() => setPage(start / pageSize + 1)}>Next</button>
    </div>}
    <div className={styles.scope}>Only indexed GoPorted packages are shown. The Go standard library and unindexed imports are excluded.</div>
    <div className={styles.actions}>
      <button type="button" onClick={onGraph}><i className="fa-solid fa-diagram-project" aria-hidden="true" />Show graph</button>
      {total > 0 && <button type="button" onClick={copyPaths}>
        <i className="fa-regular fa-copy" aria-hidden="true" />Copy import paths
      </button>}
      {copy === 'copied' && <span role="status">Copied {total} {total === 1 ? 'path' : 'paths'}</span>}
    </div>
    {copy === 'manual' && <label>Copy these paths manually
      <textarea readOnly rows={Math.min(total, 6)} value={paths} onFocus={event => event.currentTarget.select()} />
    </label>}
  </section>;
}
