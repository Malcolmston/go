'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { search, type SearchHit } from '../api/graph';
import { docsLink } from '../askIndex';
import { AceCode } from './AceCode';

const suggestions = [
  ['Listen', 'Start a server'],
  ['WebSocket', 'Real-time connections'],
  ['JWT sign', 'Token signing'],
  ['HTML parser', 'Document parsing'],
];
const examples = [
  ['express', 'Express', 'Routing and middleware'],
  ['d3', 'D3', 'Scales and data'],
  ['decimal', 'Decimal', 'Exact arithmetic'],
  ['networkx', 'NetworkX', 'Graphs and paths'],
];

const kinds = {
  package: 'Package', type: 'Type', interface: 'Interface', func: 'Function',
  method: 'Method', const: 'Constant', var: 'Variable',
};

function Result({ hit }: { hit: SearchHit }) {
  const [expanded, setExpanded] = useState(false);
  const path = docsLink(hit.library, hit.packageImportPath);
  const href = hit.anchor ? path + '/' + encodeURIComponent(hit.anchor) : path;
  const long = hit.doc?.length > 280;
  return (
    <article className="answer-hit">
      <h3 className="doc-hit-title">
        <Link href={href}>{hit.name}</Link>
        <span>{kinds[hit.kind] ?? hit.kind}</span>
      </h3>
      <p className="answer-path">{hit.packageImportPath}</p>
      {hit.doc && <p>
        {long && !expanded ? hit.doc.slice(0, 280).trimEnd() + '…' : hit.doc}
        {long && <> <button type="button" className="answer-action" aria-expanded={expanded}
          onClick={() => setExpanded(open => !open)}>{expanded ? 'Show less' : 'Read more'}</button></>}
      </p>}
      {hit.signature && <AceCode language="golang" text={hit.signature} label="Go signature" />}
    </article>
  );
}

export function DocumentationSearch({ active = false, library, initial = '' }: {
  active?: boolean; library?: string; initial?: string;
}) {
  const [query, setQuery] = useState(initial);
  const [submitted, setSubmitted] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [kind, setKind] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active) field.current?.focus({ preventScroll: true });
  }, [active]);

  function clear() {
    request.current++;
    setQuery('');
    setSubmitted('');
    setFailed(false);
    setPending(false);
    setHits([]);
    setKind('');
    field.current?.focus();
  }

  const run = useCallback(async (value: string) => {
    const q = value.trim();
    if (!q) return;
    const id = ++request.current;
    field.current?.focus({ preventScroll: true });
    setQuery(q);
    setSubmitted(q);
    setPending(true);
    setFailed(false);
    setHits([]);
    setKind('');
    try {
      const res = library ? await search(q, 12, library) : await search(q, 12);
      if (id === request.current) setHits(res.hits);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setPending(false);
    }
  }, [library]);

  useEffect(() => {
    if (initial) void run(initial);
  }, [initial, run]);

  const availableKinds = [...new Set(hits.map(hit => hit.kind))];
  const shown = kind ? hits.filter(hit => hit.kind === kind) : hits;

  return (
    <>
      <form role="search" className="answer-form" onSubmit={e => { e.preventDefault(); void run(query); }}>
        <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
        <label className="sr-only" htmlFor="ask-doc-query">Search documentation</label>
        <input id="ask-doc-query" ref={field} type="search" value={query} maxLength={256}
          onChange={e => e.target.value ? setQuery(e.target.value) : clear()}
          onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); clear(); } }}
          placeholder="Search symbols…" />
        {(query || submitted) && <button className="answer-clear" type="button" aria-label="Clear search" onClick={clear}>
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>}
        <button className="btn primary" type="submit" disabled={!query.trim() || (pending && query.trim() === submitted)}>
          Search
        </button>
      </form>
      <p className="answer-context">Results from {library ? library + ' in the Go API index' : 'the Go API index'}. <Link href="/explore">Browse all libraries</Link></p>

      <div role="status" className="sr-only">
        {pending ? 'Searching documentation…' : submitted && !failed && shown.length
          ? shown.length + ' results for ' + submitted : ''}
      </div>
      {submitted && (
        <section className="answer-results" aria-label="Search results" aria-busy={pending}>
          <div className="answer-result-head">
            <h2>Results for “{submitted}”</h2>
            {availableKinds.length > 1 && (
              <div className="ask-filters" role="group" aria-label="Filter results by kind">
                <button type="button" aria-pressed={!kind} onClick={() => setKind('')}>All ({hits.length})</button>
                {availableKinds.map(k => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                    {kinds[k]} ({hits.filter(hit => hit.kind === k).length})
                  </button>
                ))}
              </div>
            )}
          </div>
          {pending ? <p>Searching documentation…</p> : failed ? (
            <div role="alert">
              <p>Search is temporarily unavailable.</p>
              <button className="answer-action" type="button" onClick={() => void run(submitted)}>Try again</button>
            </div>
          ) : !hits.length ? (
            <div role="status">
              <h3>No matching symbols</h3>
              <p>Try a shorter name or a package path, such as <code>goported.com/express</code>.</p>
            </div>
          ) : shown.map(hit => <Result key={hit.id} hit={hit} />)}
        </section>
      )}

      {!pending && !hits.length && (
        <div className="answer-starters">
          <section>
            <h2>Try a search</h2>
            {suggestions.map(([q, hint]) => (
              <button type="button" key={q} aria-label={q} onClick={() => void run(q)}>
                <span>{q}</span><small>{hint}</small>
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
              </button>
            ))}
          </section>
          <section>
            <h2>Runnable examples</h2>
            {examples.map(([id, title, hint]) => (
              <Link key={id} href={'/lib/' + id + '#examples'}>
                <span>{title}</span><small>{hint}</small>
                <i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </Link>
            ))}
          </section>
        </div>
      )}
    </>
  );
}

export function DocumentationAsk() {
  return (
    <section className="view active answers-view" id="view-ask">
      <header className="portal-page-head">
        <h1>Search the documentation</h1>
        <p className="lead">Look up a Go package, function or type. Open a result to jump straight to its API reference.</p>
      </header>
      <DocumentationSearch />
    </section>
  );
}
