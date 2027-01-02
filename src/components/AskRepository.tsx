'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { GraphData } from '../api/graph';
import { slug } from '../askIndex';
import { cloneCommand, installCommand, moduleVersion } from '../askVersion';
import { withBase } from '../basePath';
import { LIBS, type Lib } from '../data';
import { ecosystemOf } from '../libraryOrigins';
import { gitPage, repositoryPage } from '../services';
import { AceCode } from './AceCode';
import { LibraryMark } from './LibraryMark';
import styles from './AskRepository.module.css';

function count(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  return <span><strong>{value.toLocaleString('en-US')}</strong> {label}{value === 1 ? '' : 's'}</span>;
}

function RepositoryCard({ lib, latest, packageCount, symbolCount }: {
  lib: Lib; latest: string | null | undefined; packageCount?: unknown; symbolCount?: unknown;
}) {
  const origin = ecosystemOf(lib);
  const [showClone, setShowClone] = useState(false);
  return (
    <article className={styles.card} aria-label={lib.name + ' repository'}>
      <div className={styles.heading}>
        <LibraryMark className={styles.icon} id={lib.id} origin={origin} />
        <div className={styles.identity}>
          <strong>{lib.name}</strong>
          <span>{lib.pkg}</span>
        </div>
        {latest && <span className={styles.version}><i aria-hidden="true" className="fa-solid fa-tag" />{latest}</span>}
      </div>
      <div className={styles.summary}>{lib.tagline}</div>
      <div className={styles.meta}>
        <span>{origin} · {lib.node}</span>
        {count(packageCount, 'package')}
        {count(symbolCount, 'symbol')}
      </div>
      {latest ? <AceCode language="sh" label={lib.tool ? 'Install CLI' : 'Add to project'} text={installCommand(lib, latest)} /> :
        <div className={styles.notice} role="status">{latest === undefined ? 'Checking the Go repository…' : 'Latest version unavailable.'}</div>}
      <div className={styles.actions}>
        <Link href={gitPage(lib.id)}><i aria-hidden="true" className="fa-solid fa-code-branch" />Browse Git</Link>
        <Link href={repositoryPage(lib.id)}><i aria-hidden="true" className="fa-solid fa-box" />Versions</Link>
        <Link href={'/lib/' + lib.id}><i aria-hidden="true" className="fa-solid fa-book-open" />Docs</Link>
        <button type="button" aria-expanded={showClone} onClick={() => setShowClone(open => !open)}>
          Clone<i aria-hidden="true" className={'fa-solid fa-chevron-' + (showClone ? 'up' : 'down')} />
        </button>
      </div>
      {showClone && <AceCode language="sh" label="Git" text={cloneCommand(lib)} />}
    </article>
  );
}

// Only use the ID, a canonical version, and nonnegative counts from the tool
// payload. Commands, destinations and descriptions always come from the catalog.
export function AskRepository({ output }: { output: unknown }) {
  if (!output || typeof output !== 'object' || !('found' in output) || output.found !== true) return null;
  const { library, latest, packageCount, symbolCount } = output as Record<string, unknown>;
  const lib = LIBS.find(item => item.id === library);
  return lib ? <RepositoryCard key={lib.id} lib={lib} latest={moduleVersion(latest)}
    packageCount={packageCount} symbolCount={symbolCount} /> : null;
}

// Direct /repo lookups use the same public endpoint as the Modules page.
// Keep a version paired with its module even while the next lookup is loading.
export function RepositoryLookup({ library, graph }: { library: Lib; graph?: GraphData | null }) {
  const [result, setResult] = useState<{ id: string; latest: string | null }>();
  const id = library.id;
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    let active = true;
    void fetch(withBase('/api/repository?module=' + encodeURIComponent(id)), { signal: controller.signal })
      .then(async response => response.ok ? moduleVersion((await response.json())?.latest) : null)
      .catch(() => null)
      .then(latest => {
        clearTimeout(timer);
        if (active) setResult({ id, latest });
      });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [id]);
  const entry = graph?.libraries?.find(item => slug(item.id) === id);
  return <RepositoryCard key={id} lib={library} latest={result?.id === id ? result.latest : undefined}
    packageCount={entry?.packageCount} symbolCount={entry?.symbolCount} />;
}
