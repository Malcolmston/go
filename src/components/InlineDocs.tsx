'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { search, type SearchHit, type SearchResult } from '../api/graph';
import { docsLink, slug } from '../askIndex';
import { AceCode } from './AceCode';

type Props = { query: string; library?: string };
const kinds = {
  package: 'Package', type: 'Type', interface: 'Interface', func: 'Function',
  method: 'Method', const: 'Constant', var: 'Variable',
};

function DocHit({ hit }: { hit: SearchHit }) {
  const href = docsLink(hit.library, hit.packageImportPath) + (hit.anchor ? '/' + encodeURIComponent(hit.anchor) : '');
  const description = useId();
  const [expanded, setExpanded] = useState(false);
  const doc = hit.doc?.trim() || '';
  const first = doc.split(/\n\s*\n/, 1)[0];
  const intro = first.replace(/\s+/g, ' ');
  const preview = intro.length > 220 ? intro.slice(0, 220).replace(/\s+\S*$/, '') + '…' : intro;
  const signature = hit.signature && <AceCode language="golang" label="Go signature" text={hit.signature} />;
  return (
    <article className="answer-hit">
      <h3 className="doc-hit-title"><Link href={href}>{hit.name}</Link> <span>{kinds[hit.kind]}</span></h3>
      <p className="answer-path">{hit.packageImportPath}</p>
      {doc && <p>
        <span id={description}>{expanded ? doc : preview}</span>
        {(first !== doc || intro !== preview) && <> <button className="answer-action" type="button"
          aria-controls={description} aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
          {expanded ? 'Show less' : 'Read more'}
        </button></>}
      </p>}
      {hit.signature && (hit.signature.length > 360 || hit.signature.split('\n').length > 6
        ? <details><summary>Show full declaration</summary>{signature}</details>
        : signature)}
    </article>
  );
}

function Lookup({ query, library }: Props) {
  const [result, setResult] = useState<SearchResult | 'failed'>();
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let current = true;
    const request = library ? search(query, 6, library) : search(query, 6);
    request.then(data => { if (current) setResult(data); })
      .catch(() => { if (current) setResult('failed'); });
    return () => { current = false; };
  }, [query, library, retry]);

  const retryButton = <button className="answer-action" type="button"
    onClick={() => { setResult(undefined); setRetry(n => n + 1); }}>Try again</button>;
  if (!result) return <p role="status">Searching the Go API…</p>;
  if (result === 'failed') return <div role="alert">Documentation search is unavailable. {retryButton}</div>;
  const { hits, backend } = result;
  if (!hits.length) return (
    <div role="status">
      <p>No matching symbols{library && ' in ' + library}. Try a shorter function name or a package path.</p>
      {library ? <Link href={'/lib/' + encodeURIComponent(slug(library)) + '#api'}>Browse the API</Link>
        : <Link href="/explore">Browse packages</Link>}
      {backend === 'fallback' && <> The live index is unavailable. {retryButton}</>}
    </div>
  );
  const more = hits.length - 3;
  return (
    <>
      <span className="sr-only" role="status">{hits.length} API {hits.length === 1 ? 'match' : 'matches'} for {query}</span>
      {hits.slice(0, expanded ? hits.length : 3).map(hit => <DocHit key={hit.id} hit={hit} />)}
      {more > 0 && <button className="answer-action" type="button" aria-expanded={expanded}
        onClick={() => setExpanded(open => !open)}>
        {expanded ? 'Show fewer matches' : 'Show ' + more + (more === 1 ? ' more match' : ' more matches')}
      </button>}
    </>
  );
}

export function InlineDocs({ query, library }: Props) {
  const q = query.trim();
  return (
    <section className="inline-docs" aria-label="Go API documentation">
      {q ? <Lookup key={JSON.stringify([q, library])} query={q} library={library} />
        : <p role="status">Ask for a function, type or package, such as “docs for express Listen”.</p>}
    </section>
  );
}
