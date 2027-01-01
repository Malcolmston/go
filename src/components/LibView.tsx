import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import Link from 'next/link';
import { CodeBlock, CompareCard, DocsApp, esc, hi, hx } from 'go-ui';
import type { Lib } from '../data';
import { parityFor, repoKey, measuredParityFor } from '../parityLookup';
import { withBase } from '../basePath';
import { Html } from './Html';
import type { ExampleDoc } from '../../api/_lib/data';
import { ExampleProject } from './ExampleProject';

export interface LibViewProps {
  lib: Lib;
  example?: ExampleDoc | null;
  exampleId?: string;
}

// docKey derives the bundled doc-index filename for a library from its GitHub
// repo URL (its last path segment), matching what gendocs writes into
// web/public/docs/<repo>.json — e.g. ".../socket.io" -> "socket.io".
function docKey(lib: Lib): string {
  return lib.repo.replace(/\/+$/, '').split('/').pop() ?? lib.id;
}

type Sub = 'overview' | 'examples' | 'api' | 'parity';

const SUBS: { id: Sub; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'examples', label: 'Examples' },
  { id: 'api', label: 'API' },
  { id: 'parity', label: 'Parity' },
];

// LibView renders a single library's page. The content is split into sub-tabs
// (Overview / Examples / API / Parity) under a persistent hero, so each concern
// is its own view instead of one long scroll.
export function LibView({ lib, example, exampleId }: LibViewProps) {
  const idb = lib.id;
  const source = lib.source ?? 'Node.js';
  const parity = parityFor(lib);
  const measured = measuredParityFor(lib);
  const [sub, setSub] = useState<Sub>('overview');
  // Keep tabs inert until this route (not just the persistent shell) has hydrated.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // Search-result links have to open the API tab before the target can exist.
  useEffect(() => {
    const sync = () => {
      if (/^#(?:sym-|doc\/)/.test(window.location.hash)) setSub('api');
      else if (window.location.hash === '#examples') setSub('examples');
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [loadedExample, setLoadedExample] = useState<ExampleDoc | null>(null);
  const [exampleFailed, setExampleFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const project = example ?? loadedExample;
  useEffect(() => {
    if (sub !== 'examples' || !exampleId || project) return;
    const controller = new AbortController();
    setExampleFailed(false);
    fetch(withBase('example-projects/' + encodeURIComponent(exampleId) + '.json'), { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Example unavailable'); return response.json(); })
      .then((value: ExampleDoc) => {
        if (typeof value.code !== 'string' || typeof value.path !== 'string') throw new Error('Invalid example');
        if (!controller.signal.aborted) setLoadedExample(value);
      })
      .catch(() => { if (!controller.signal.aborted) setExampleFailed(true); });
    return () => controller.abort();
  }, [sub, exampleId, project, retry]);

  const tabRefs = useRef<Partial<Record<Sub, HTMLButtonElement | null>>>({});

  const tabId = (id: Sub) => `${idb}-tab-${id}`;
  const panelId = (id: Sub) => `${idb}-panel-${id}`;

  // WAI-ARIA tabs pattern: the tablist is one tab stop (roving tabindex) and
  // Left/Right/Home/End move between tabs, activating as they go.
  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = SUBS.findIndex((t) => t.id === sub);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % SUBS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + SUBS.length) % SUBS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SUBS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const id = SUBS[next].id;
    setSub(id);
    tabRefs.current[id]?.focus();
  };

  return (
    <section className="view active" id={`view-${lib.id}`}>
      <div className="libhero portal-libhero" style={{ '--lib-soft': hx(lib.accent, '1f'), '--lib-accent': lib.accent } as CSSProperties}>
        <div className="row">
          <Html html={lib.icon} className="mono" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="portal-lib-source">{source} → Go</div><h2>{lib.name} <span className="muted portal-lib-suffix">for Go</span></h2>
            <div className="pkg mono">{lib.pkg}</div>
            <p className="tagline">{lib.tagline}</p>
          </div>
        </div>
        <div className="actions">
          <a className="pill b" href={lib.repo} target="_blank" rel="noopener"><i className="fa-brands fa-github" />&nbsp;GitHub</a>
          {/* Docs are self-contained: the "API docs" pill switches to this page's
              API sub-tab (rendered inline) rather than sending the reader off to
              the external github.io docs site. Source ≠ docs, so the GitHub pill
              above still points at the repository. */}
          <button type="button" className="pill b" disabled={!ready} onClick={() => setSub('api')}><i className="fa-solid fa-book" /> API docs</button>{(example || exampleId) && <button type="button" className="pill b" disabled={!ready} onClick={() => setSub('examples')}><i className="fa-solid fa-code" aria-hidden="true" /> Example project</button>}
          {lib.inRepo ? <span className="pill">In-repo module</span> : <a className="pill b" href={`${lib.repo}/releases`} target="_blank" rel="noopener noreferrer"><i className="fa-solid fa-tag" aria-hidden="true" /> Releases</a>}
          <span className="pill">ports <b style={{ color: 'var(--fg)', marginLeft: '.25rem' }}>{lib.node}</b></span>
        </div>
      </div>

      <Html tag="p" className="muted" html={esc(lib.blurb).replace(/&lt;(\/?(?:b|code))&gt;/g, '<$1>')} />

      <div className="libtabs" role="tablist" aria-label={`${lib.name} sections`}>
        {SUBS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            disabled={!ready}
            id={tabId(t.id)}
            aria-selected={sub === t.id}
            aria-controls={panelId(t.id)}
            tabIndex={sub === t.id ? 0 : -1}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            className={`libtab${sub === t.id ? ' active' : ''}`}
            style={sub === t.id ? ({ '--lib-accent': lib.accent } as CSSProperties) : undefined}
            onClick={() => setSub(t.id)}
            onKeyDown={onTabKeyDown}
          >
            {t.label}
          </button>
        ))}
      </div>

      {sub === 'overview' && (
        <div
          className="libpanel"
          role="tabpanel"
          id={panelId('overview')}
          aria-labelledby={tabId('overview')}
          tabIndex={0}
        >
          <div className="sec-h" id={`${idb}-install`}><span className="bar" /><h3 style={{ margin: 0 }}>Install</h3></div>
          {lib.pkg.startsWith('github.com/malcolmston/go/') ? <><p className="muted">Initial in-repository module. Install from main; no version tag yet.</p><CodeBlock lang="shell" html={`go get ${lib.pkg}@main`} /></> : lib.inRepo ? <><p className="muted">Maintained in the aggregator. Clone the repository to use this module locally.</p><CodeBlock lang="shell" html={`git clone https://github.com/malcolmston/go\ncd go/${lib.id}\n${lib.tool ? 'GOWORK=off go build -o react .' : 'GOWORK=off go test ./...'}`} /></> : <CodeBlock lang="shell" html={`<span class="tok-c">$</span> go get ${lib.pkg}`} />}

          <div className="sec-h" id={`${idb}-quick`}><span className="bar" /><h3 style={{ margin: 0 }}>Quick start</h3></div>
          <CodeBlock lang={lib.tool ? 'shell' : 'main.go'} html={hi(lib.go_code)} />

          <div className="sec-h" id={`${idb}-feat`}><span className="bar" /><h3 style={{ margin: 0 }}>Features</h3></div>
          <ul className="feat" style={{ '--lib-accent': lib.accent } as CSSProperties}>
            {lib.features.map((f, i) => <Html tag="li" html={f} key={i} />)}
          </ul>
        </div>
      )}

      {sub === 'examples' && (
        <div
          className="libpanel"
          role="tabpanel"
          id={panelId('examples')}
          aria-labelledby={tabId('examples')}
          tabIndex={0}
        >
          {project ? <ExampleProject example={project} /> : exampleId && <section className="card" aria-label="Runnable example project" aria-busy={!exampleFailed}>
            {exampleFailed ? <><p>Couldn't load the example project.</p><button className="btn" type="button" onClick={() => setRetry(value => value + 1)}>Try again</button></> : <p role="status">Loading example project…</p>}
          </section>}
          {!lib.tool && <><div className="sec-h" id={`${idb}-cmp`}><span className="bar" /><h3 style={{ margin: 0 }}>{source} → Go</h3></div>
          <p className="muted">Examples of the upstream {source} API and the independently implemented Go port. See the parity report for measured compatibility.</p>
          <div className="compare">
            <CompareCard name={source} color="var(--node)" html={hi(lib.node_code)} />
            <CompareCard name="Go" color="var(--go)" html={hi(lib.go_code)} />
          </div>

          </>}
          <div className="sec-h" id={`${idb}-more`}><span className="bar" /><h3 style={{ margin: 0 }}>Going further</h3></div>
          <p className="muted">A fuller example wiring {lib.name} into a real program.</p>
          <CodeBlock lang={lib.tool ? 'shell' : 'go'} html={lib.integrate} />

          <div className="note">
            More runnable, per-package examples are in the <button type="button" className="linklike" onClick={() => setSub('api')}>API reference</button> — every function and type documents its own usage.
          </div>
        </div>
      )}

      {sub === 'api' && (
        <div
          className="libpanel"
          role="tabpanel"
          id={panelId('api')}
          aria-labelledby={tabId('api')}
          tabIndex={0}
        >
          <div className="sec-h" id={`${idb}-api`}><span className="bar" /><h3 style={{ margin: 0 }}>API reference</h3></div>
          <p className="muted">The complete package-by-package Go API reference, generated from source — every exported type, function and method, with signatures, doc comments and runnable examples.</p>
          {/* Full Javadoc-style reference rendered inline. hashRouting is off so the
              renderer does not fight the aggregator's hash-based tab router. The
              doc index is the per-library file bundled by gendocs at build time.
              The header symbol search uses the local BM25 /api/search
              endpoint scoped to this library (docKey mirrors symbols.library),
              falling back to the local index on GitHub Pages / any failure. */}
          <DocsApp
            url={withBase(`docs/${docKey(lib)}.json`)}
            title={lib.pkg}
            hashRouting={false}
            searchEndpoint={withBase('api/search')}
            library={docKey(lib)}
          />
        </div>
      )}

      {sub === 'parity' && (
        <div
          className="libpanel"
          role="tabpanel"
          id={panelId('parity')}
          aria-labelledby={tabId('parity')}
          tabIndex={0}
        >
          <div className="sec-h" id={`${idb}-parity`}><span className="bar" /><h3 style={{ margin: 0 }}>Upstream parity</h3></div>
          {measured ? (
            <>
              <p className="muted">Measured against <b>{measured.upstream}</b> using the initial pinned upstream oracle. Declared deviations are excluded from the score; this is not full API conformance. See the <Link href={`/parity/${encodeURIComponent(repoKey(lib))}`}>{lib.name} parity record</Link> for case results and coverage.</p>
              <div className="parity-tiles">
                <div className="parity-tile" style={{'--lib-accent': lib.accent} as CSSProperties}><div className="parity-num">{measured.parityPercent}%</div><div className="parity-lbl">compared parity</div></div>
                <div className="parity-tile"><div className="parity-num">{measured.match}/{measured.cases}</div><div className="parity-lbl">cases matched</div></div>
                <div className="parity-tile"><div className="parity-num">{measured.deviations}</div><div className="parity-lbl">declared deviations</div></div>
                <div className="parity-tile"><div className="parity-num">{measured.mismatch}</div><div className="parity-lbl">unexpected mismatches</div></div>
              </div>
              <p><a href={`https://github.com/malcolmston/go/blob/main/parity/${lib.id}/parity.json`}>Raw parity report</a></p>
            </>
          ) : parity ? (
            <>
              <p className="muted">
                This score is <b>live</b> — regenerated on every deploy from{' '}
                <a href={`${lib.repo}/blob/main/parity.json`} target="_blank" rel="noopener"><code>parity.json</code></a>,
                which the port's parity CI pipeline publishes. It measures the Go port against the original library by syncing
                that library's own test suite and closing the gaps those tests expose. See the{' '}
                <Link href={`/parity/${encodeURIComponent(repoKey(lib))}`}>{lib.name} parity record</Link> for the
                stages of the run, every upstream symbol compared with its Go counterpart, and every individual case.
              </p>
              <div className="parity-tiles">
                <div className="parity-tile" style={{ '--lib-accent': lib.accent } as CSSProperties}>
                  <div className="parity-num">{parity.after}</div><div className="parity-lbl">measured parity</div>
                </div>
                <div className="parity-tile">
                  <div className="parity-num">{parity.before} → {parity.after}</div><div className="parity-lbl">before → after audit</div>
                </div>
                <div className="parity-tile">
                  <div className="parity-num">{parity.casesSynced.toLocaleString()}</div><div className="parity-lbl">cases asked of both</div>
                </div>
                <div className="parity-tile">
                  <div className="parity-num">{parity.gapsClosed}</div><div className="parity-lbl">behavior gaps closed</div>
                </div>
              </div>
            </>
          ) : (
            <p className="muted">
              {lib.name} is not yet audited against an upstream test suite, so it has no live parity score. Its pipeline still
              builds and tests the port on every push — see the <Link href="/parity">Parity</Link> page for how a
              measured score is produced, or{' '}
              <a href={lib.inRepo ? 'https://github.com/malcolmston/go/actions' : `${lib.repo}/actions`} target="_blank" rel="noopener">view CI ↗</a>.
            </p>
          )}
        </div>
      )}

      <style>{libTabsCss}</style>
    </section>
  );
}

const libTabsCss = `
.libtabs { display:flex; flex-wrap:wrap; gap:.4rem; margin:1rem 0 1.4rem; border-bottom:1px solid var(--edge); padding-bottom:.6rem; }
.libtab {
  font: inherit; font-size:.92rem; font-weight:600; cursor:pointer;
  padding:.4rem .85rem; border-radius:999px; border:1px solid transparent;
  background:transparent; color:var(--fg-muted); transition:color .12s, background .12s, border-color .12s;
}
.libtab:hover { color:var(--fg); background:var(--glass); }
.libtab.active {
  color:var(--fg); background:var(--glass-2); box-shadow:var(--hi);
  border-color:var(--edge); border-bottom:2px solid var(--lib-accent, var(--accent));
}
.libpanel { animation:libpanel-in .18s ease both; }
@keyframes libpanel-in { from { opacity:0; transform:translateY(4px); } to { opacity:1; transform:none; } }
.linklike { background:none; border:none; padding:0; font:inherit; color:var(--link); cursor:pointer; text-decoration:underline; }
@media (prefers-reduced-motion: reduce) { .libpanel { animation:none; } }
`;
