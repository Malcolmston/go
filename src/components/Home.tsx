'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CodeBlock, hi } from 'go-ui';
import { GO_GIT, GO_REPOSITORY } from '../services';
import { LIBS } from '../data';
import { EcosystemIcon, ecosystemOf } from './EcosystemIcon';
import { groupByOrigin } from '../libraryOrigins';
import { LibCard } from './LibCard';

export interface HomeStats {
  packages: number;
  symbols: number;
  parityReports: number;
  examples?: number;
}
export interface HomeProps {
  go: (id: string) => void;
  stats?: HomeStats;
}

const ecosystems = groupByOrigin(LIBS, ecosystemOf).map(([name]) => name);
const format = (n?: number) => n?.toLocaleString('en-US') ?? '—';

export function Home({ go, stats }: HomeProps) {
  const [query, setQuery] = useState('');
  const [ecosystem, setEcosystem] = useState('All');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const libraries = LIBS.filter((lib) => {
    const source = ecosystemOf(lib);
    const haystack = [lib.name, lib.id, lib.pkg, lib.node, source, lib.tagline, ...lib.tags].join(' ').toLowerCase();
    return (ecosystem === 'All' || source === ecosystem) && terms.every(term => haystack.includes(term));
  });

  return (
    <section className="view active portal-home" id="view-home">
      <div className="portal-hero">
        <div className="portal-hero-copy">
          <p className="portal-eyebrow"><span className="portal-status-dot" /> Open-source Go collection</p>
          <h1>Familiar libraries.<br/><span>Reimagined in Go.</span></h1>
          <p className="lead">The APIs you know, with native Go implementations. Find a port, read its reference, run a real example, and compare behavior with its upstream library.</p>
          <div className="cta">
            <Link className="btn primary" href="/howto">Get started <i className="fa-solid fa-arrow-right" aria-hidden="true"/></Link>
            <a className="btn" href="#library-catalog">Browse all libraries</a>
          </div>
        </div>
        <div className="portal-terminal">
          <div className="portal-terminal-head"><span><i className="fa-solid fa-terminal" aria-hidden="true"/> Quick start</span><span>Go modules</span></div>
          <div className="portal-terminal-body">
            <div className="portal-terminal-kicker">Install just what you need</div>
            <CodeBlock lang="terminal" html={hi('go mod init example\ngo get goported.com/express\ngo doc goported.com/express')}/>
            <div className="portal-terminal-links">
              <Link href="/lib/express">Express documentation <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"/></Link>
              <Link href="/explore">Explore dependencies <i className="fa-solid fa-arrow-right" aria-hidden="true"/></Link>
            </div>
          </div>
        </div>
      </div>

      <div className="portal-stats" aria-label="Collection statistics">
        <div className="stat"><b>{LIBS.length}</b><span>Go libraries</span></div>
        <div className="stat"><b>{format(stats?.packages)}</b><span>Documented packages</span></div>
        <div className="stat"><b>{format(stats?.symbols)}</b><span>Exported API symbols</span></div>
        <div className="stat"><b>{format(stats?.parityReports)}</b><span>Parity reports</span></div>
      </div>

      <div className="portal-shortcuts">
        <Link href="/ask"><span className="shortcut-icon"><i className="fa-solid fa-magnifying-glass" aria-hidden="true"/></span><span><strong>Find an API</strong><small>Search functions and types across all libraries.</small></span><i className="fa-solid fa-chevron-right" aria-hidden="true"/></Link>
        <Link href="/parity"><span className="shortcut-icon"><i className="fa-solid fa-scale-balanced" aria-hidden="true"/></span><span><strong>Compare behavior</strong><small>Inspect measured upstream compatibility.</small></span><i className="fa-solid fa-chevron-right" aria-hidden="true"/></Link>
        <Link href="/howto"><span className="shortcut-icon"><i className="fa-solid fa-code" aria-hidden="true"/></span><span><strong>{stats?.examples ? format(stats.examples) + ' runnable examples' : 'Runnable examples'}</strong><small>Start from real, committed Go modules.</small></span><i className="fa-solid fa-chevron-right" aria-hidden="true"/></Link>
      </div>

      <section className="portal-catalog" id="library-catalog" aria-labelledby="catalog-title">
        <div className="portal-section-header">
          <div><h2 id="catalog-title">Pick a library</h2><p>Standalone Go modules organized by upstream ecosystem.</p></div>
          <p className="catalog-count" role="status">{libraries.length} of {LIBS.length} libraries</p>
        </div>
        <div className="portal-catalog-controls">
          <div className="portal-field"><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /><label htmlFor="library-search" className="sr-only">Search libraries</label>
            <input id="library-search" type="search" placeholder="Search library, package or feature…" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <div className="portal-filters" role="group" aria-label="Filter by ecosystem">
            {['All', ...ecosystems].map(source => (
              <button type="button" key={source} aria-pressed={source === ecosystem} onClick={() => setEcosystem(source)}>
                <EcosystemIcon name={source} />{source === 'All' ? 'All ecosystems' : source}
              </button>
            ))}
          </div>
        </div>
        {libraries.length ? groupByOrigin(libraries, ecosystemOf).map(([name, group]) => (
          <section key={name} className="origin-catalog" aria-label={name + ' libraries'}>
            <h2 className="origin-title"><EcosystemIcon name={name} />{name}<span>{group.length}</span></h2>
            <div className="grid g3 portal-library-grid">
              {group.map(lib => <LibCard key={lib.id} lib={lib} onOpen={go} />)}
            </div>
          </section>
        )) :
          <div className="card catalog-empty"><h3>No libraries match your search</h3><p>Try a different name or ecosystem.</p><button className="btn" type="button" onClick={()=>{setQuery('');setEcosystem('All');}}>Reset filters</button></div>}
      </section>
      <div className="portal-contribute">
        <div><h3>Build with the collection</h3><p>Browse the source, choose a module version or <Link href="/developers">submit a contribution</Link>.</p></div>
        <div className="portal-service-links">
          <a href={GO_GIT + '/'} className="btn" target="_blank" rel="noopener noreferrer"><i className="fa-solid fa-code-branch" aria-hidden="true"/> Git <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"/></a>
          <Link href={GO_REPOSITORY} className="btn"><i className="fa-solid fa-box-open" aria-hidden="true"/> Go Repository</Link>
        </div>
      </div>
    </section>
  );
}
