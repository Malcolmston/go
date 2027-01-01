'use client';
import Link from 'next/link';
import { useState } from 'react';
import { LIBS } from '../data';
import { SecH } from './SecH';
import { LibCard } from './LibCard';

export interface HomeStats {
  packages: number;
  symbols: number;
  parityReports: number;
}

export interface HomeProps {
  go: (id: string) => void;
  stats?: HomeStats;
}

// Home is the landing hero + library grid + "why this exists" section.
export function Home({ go, stats }: HomeProps) {
  const [query, setQuery] = useState('');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const libraries = LIBS.filter((lib) => {
    const haystack = [lib.name, lib.id, lib.pkg, lib.node, lib.source ?? 'Node.js', lib.tagline, ...lib.tags].join(' ').toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
  return (
    <section className="view active" id="view-home">
      <div className="hero">
        <div className="mesh pointer-events-none select-none" aria-hidden="true" />
        <span className="chip"><span className="pulse" /> Standard-library-first · Go 1.23+</span>
        <h1>The libraries you know,<br />reimagined&nbsp;in&nbsp;Go.</h1>
        <p className="lead">Explore familiar APIs from Node.js, Python and other ecosystems, reimplemented as standalone Go modules. Browse documentation, examples and measured compatibility with the original libraries.</p>
        <div className="cta">
          <Link className="btn primary" href="/howto">Get started →</Link>
          <a className="btn" href="https://github.com/malcolmston/go" target="_blank" rel="noopener"><i className="fa-brands fa-github" />&nbsp;View on GitHub</a>
        </div>
      </div>

      <div className="bento reveal">
        {/* Derived from LIBS so the headline count can never drift from the
            grid below it (it was hard-coded at 33 while LIBS held 38). */}
        <div className="stat"><b>{LIBS.length}</b><span>Go libraries</span></div>
        <div className="stat"><b>{stats?.packages.toLocaleString('en-US') ?? '—'}</b><span>documented packages</span></div>
        <div className="stat"><b>{stats?.symbols.toLocaleString('en-US') ?? '—'}</b><span>exported API symbols</span></div>
        <div className="stat"><b>{stats?.parityReports.toLocaleString('en-US') ?? '—'}</b><span>parity reports</span></div>
      </div>

      <SecH style={{ marginTop: 0 }}>Pick a library</SecH>
      <p className="muted" style={{ marginTop: '-.3rem' }}>Each is a standalone Go module — use one, or wire them together.</p>
      <div style={{ marginTop: '1rem' }}>
        <label htmlFor="library-search" className="sr-only">Search libraries</label>
        <input id="library-search" type="search" className="docs-nav-search catalog-search" placeholder="Search libraries, packages, or features" value={query} onChange={(event) => setQuery(event.target.value)} />
        <p role="status" className="muted small" style={{ marginTop: '.5rem' }}>{libraries.length} of {LIBS.length} modules</p>
      </div>
      {libraries.length ? <div className="grid g3" style={{ marginTop: '1.2rem' }}>
        {libraries.map((l) => <LibCard lib={l} key={l.id} onOpen={go} />)}
      </div> : <div className="card catalog-empty"><h3>No libraries match your search</h3><p>Try a library name, ecosystem, or feature.</p><button className="btn" type="button" onClick={() => setQuery('')}>Clear search</button></div>}


      <SecH style={{ marginTop: '3rem' }}>Why this exists</SecH>
      <div className="grid g3">
        <div className="card"><span className="ico"><i className="fa-solid fa-bullseye" /></span><h3>Familiar APIs</h3><p className="muted">If you know Express or Passport in Node, you already know these. The same concepts — handlers, middleware, strategies, rooms — mapped to idiomatic Go.</p></div>
        <div className="card"><span className="ico"><i className="fa-solid fa-feather" /></span><h3>Almost no dependencies</h3><p className="muted">Real protocols implemented from scratch on the standard library: RFC 6455 WebSockets, Engine.IO/Socket.IO codecs, JWT/JWKS, ANSI. Most modules use only the standard library; consult each module for its dependencies.</p></div>
        <div className="card"><span className="ico"><i className="fa-solid fa-plug" /></span><h3>Interoperable</h3><p className="muted">Socket.IO talks to the real <code>socket.io-client@4</code>. Passport JWTs verify against <code>jsonwebtoken</code>. Express mounts any <code>net/http</code> handler.</p></div>
      </div>
    </section>
  );
}
