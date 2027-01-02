'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { search, type SearchResult } from '../../src/api/graph';
import { docsLink } from '../../src/askIndex';
import { LIBS } from '../../src/data';
import { repoKey } from '../../src/parityLookup';

type Props = { query: string; library?: string };
const limit = 12;
const kinds = {
  package: 'Package', type: 'Type', interface: 'Interface', func: 'Function',
  method: 'Method', const: 'Constant', var: 'Variable',
};

function Results({ query, library }: Props) {
  const [result, setResult] = useState<SearchResult | 'failed'>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const data = library ? await search(query, limit, library) : await search(query, limit);
        if (active) setResult(data);
      } catch {
        if (active) setResult('failed');
      }
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, library, attempt]);

  const retry = <button type="button" onClick={() => {
    setResult(undefined);
    setAttempt(n => n + 1);
  }}>Try again</button>;
  if (!result) return <p className="repo-count" role="status">Searching Go symbols…</p>;
  if (result === 'failed') return <p role="alert">Symbol search is unavailable. {retry}</p>;
  const { hits, backend } = result;
  return (
    <>
      <p className="repo-count" role="status">
        {!hits.length ? 'No matching symbols. Try a shorter name.' :
          hits.length === limit ? 'Top ' + limit + ' results' : hits.length + (hits.length === 1 ? ' result' : ' results')}
        {backend === 'fallback' && <> The live index is unavailable. {retry}</>}
      </p>
      {hits.map(hit => {
        const href = docsLink(hit.library, hit.packageImportPath) + (hit.anchor ? '/' + encodeURIComponent(hit.anchor) : '');
        const doc = hit.doc?.trim().split(/\n\s*\n/, 1)[0].replace(/\s+/g, ' ');
        return (
          <article className="repo-result" key={hit.id}>
            <h3><Link href={href}>{hit.name}</Link> <span>{hit.packageImportPath}</span></h3>
            {doc && <p>{doc.length > 220 ? doc.slice(0, 220).replace(/\s+\S*$/, '') + '…' : doc}</p>}
            <small>{kinds[hit.kind]}</small>
          </article>
        );
      })}
    </>
  );
}

export default function SymbolResults({ query, library }: Props) {
  const term = query.trim();
  const lib = LIBS.find(item => item.id === library);
  const scope = lib ? repoKey(lib) : library;
  return (
    <div className="repo-symbols">
      {term ? <Results key={JSON.stringify([term, scope])} query={term} library={scope} /> :
        <p className="repo-count" role="status">Enter a symbol name to search the Go API.</p>}
    </div>
  );
}
