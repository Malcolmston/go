'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { search, type SearchHit } from '../api/graph';
import { SecH } from './SecH';

const suggestions = ['Parse URL', 'WebSocket', 'JWT sign', 'HTML parser'];

export function DocumentationAsk() {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  async function run(value: string) {
    const q = value.trim();
    if (!q) return;
    const id = ++request.current;
    setSubmitted(q);
    setPending(true);
    setFailed(false);
    setHits([]);
    try {
      const res = await search(q, 12);
      if (id === request.current) setHits(res.hits);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setPending(false);
    }
  }

  return (
    <section className="view active" id="view-ask">
      <header className="hero compact-hero">
        <h1>Search the documentation</h1>
        <p className="lead">Find relevant Go functions, types and package signatures directly in the indexed documentation.</p>
      </header>
      <form className="ask-form card doc-search-form" onSubmit={e => { e.preventDefault(); void run(query); }}>
        <label className="sr-only" htmlFor="ask-doc-query">Search documentation</label>
        <input id="ask-doc-query" className="ask-input" type="search" value={query}
          maxLength={256} onChange={e => setQuery(e.target.value)} placeholder="Search functions, types or packages…" />
        <button className="btn primary" type="submit" disabled={!query.trim()}>Search</button>
      </form>
      <div className="ask-suggest">{suggestions.map(q => <button type="button" className="pill b" key={q} onClick={() => { setQuery(q); void run(q); }}>{q}</button>)}</div>
      <p className="small muted">Search uses the bundled symbol index, not a language model. For examples, open a library or <Link href="/explore">Explore the ecosystem</Link>.</p>
      <div aria-live="polite" aria-busy={pending}>
        {submitted && <SecH>Results for “{submitted}”</SecH>}
        {pending ? <p className="card muted">Searching documentation…</p> : failed ? <p role="alert" className="card muted">Search is temporarily unavailable. Please try again.</p> :
          submitted && !hits.length ? <div className="card"><h3>No matching symbols</h3><p>Try a shorter search or a specific library name.</p></div> : null}
        <div className="doc-hit-list">{hits.map(hit => (
          <article className="card doc-hit" key={hit.id}>
            <div className="doc-hit-title"><Link href={`/lib/${encodeURIComponent(hit.library)}${'#doc/' + encodeURIComponent(hit.packageImportPath) + '/' + encodeURIComponent(hit.anchor || '')}`}>{hit.name}</Link><span className="tag">{hit.kind}</span></div>
            <p className="mono small">{hit.packageImportPath}</p>
            {hit.signature && <pre><code>{hit.signature}</code></pre>}
            {hit.doc && <p>{hit.doc.length > 280 ? hit.doc.slice(0, 280) + '…' : hit.doc}</p>}
          </article>
        ))}</div>
      </div>
    </section>
  );
}
