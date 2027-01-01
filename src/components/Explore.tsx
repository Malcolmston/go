import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LIBS } from '../data';
import { ExploreNetwork } from './ExploreNetwork';
import { EcosystemIcon, ecosystemOf } from './EcosystemIcon';
import { withBase } from '../basePath';
import './AccentText.css';
import NextLink from 'next/link';
import { accentVar } from './accentText';
import {
  hasApi,
  loadFallbackGraph,
  search,
} from '../api/graph';
import type {
  EdgeKind,
  GraphData,
  GraphEdge,
  GraphPackage,
  SearchBackend,
  SearchHit,
  SymbolKind,
} from '../api/graph';

// ---------------------------------------------------------------------------
// Tunables — keep the visualization bounded and fast.
// ---------------------------------------------------------------------------
const NEAR_CAP = 10; // neighbours listed in the left panel
const HIT_CAP = 24; // search hits requested / rendered
const PARITY_MAX_BYTES = 512 * 1024; // refuse an oversized parity payload (see below)

// Colour per edge kind — shared with the legend.
const KIND_COLOR: Record<EdgeKind, string> = {
  'same-library': 'var(--edge-2)',
  reference: '#a855f7',
  import: '#3b82f6',
  'shared-upstream': '#10b981',
};

// Colour per symbol kind for the search-result chips.
const SYMBOL_COLOR: Record<SymbolKind, string> = {
  package: '#2f9bff',
  type: '#a855f7',
  interface: '#8b5cf6',
  func: '#10b981',
  method: '#22c55e',
  const: '#f59e0b',
  var: '#ef4444',
};

// Shading per hop ring, used by both the nodes and the distance legend.
const RING_COLOR = ['var(--accent)', '#f59e0b', '#8b5cf6', '#64748b'];

// Which edge kinds each distance mode walks. This is the whole definition of
// "distance" in this view, and the UI states it verbatim next to the number.
const DEP_KINDS: EdgeKind[] = ['import', 'reference', 'shared-upstream'];
const ALL_KINDS: EdgeKind[] = ['same-library', ...DEP_KINDS];
type DistMode = 'all' | 'deps';
const MODE_KINDS: Record<DistMode, EdgeKind[]> = { all: ALL_KINDS, deps: DEP_KINDS };
const MODE_LABEL: Record<DistMode, string> = { all: 'all edges', deps: 'dependency edges' };

const ACCENT_BY_LIB: Record<string, string> = Object.fromEntries(
  LIBS.map((l) => [l.id, l.accent]),
);
// Graph keys are repository names, while links use catalog slugs.
const librarySlug = (id: string) => id === 'socket.io' ? 'socketio' : id;
const accentFor = (lib: string): string => ACCENT_BY_LIB[librarySlug(lib)] || 'var(--accent)';
const catalog = new Map(LIBS.map(lib => [lib.id, lib]));

function LibraryIcon({ library }: { library: string }) {
  const lib = catalog.get(librarySlug(library));
  return lib ? <EcosystemIcon name={ecosystemOf(lib)} /> : null;
}

/** One undirected adjacency entry. `dir` records the original edge direction. */
interface Link {
  id: string;
  kind: EdgeKind;
  weight: number;
  dir: 'out' | 'in';
}
/** A neighbour of the selection, annotated with its hop distance. */
interface NearNode {
  pkg: GraphPackage;
  hops: number;
  kind: EdgeKind | null; // the edge kind at the first hop, when adjacent
  dir: 'out' | 'in' | null;
}

function buildFullGraph(graph: GraphData | null) {
  const nodes = graph?.packages ?? [];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const edges = (graph?.edges ?? []).filter(e => byId.has(e.source) && byId.has(e.target));
  const clusters = new Set(nodes.map(p => p.library));
  return { nodes, byId, edges, clusters };
}

/**
 * Undirected adjacency list, built once per graph. Every later distance query is
 * a BFS over this map, so no part of the UI ever scans the edge array again.
 */
function buildAdjacency(edges: GraphEdge[]): Map<string, Link[]> {
  const adj = new Map<string, Link[]>();
  const push = (from: string, link: Link) => {
    const cur = adj.get(from);
    if (cur) cur.push(link);
    else adj.set(from, [link]);
  };
  for (const e of edges) {
    if (!e.source || !e.target || e.source === e.target) continue;
    const kind = e.kind as EdgeKind;
    const weight = typeof e.weight === 'number' ? e.weight : 1;
    push(e.source, { id: e.target, kind, weight, dir: 'out' });
    push(e.target, { id: e.source, kind, weight, dir: 'in' });
  }
  return adj;
}

/**
 * Breadth-first hop distance from `start` over the allowed edge kinds. The
 * result is a Map of package id -> hop count (0 for the start itself); ids
 * absent from the map are unreachable under that edge filter.
 */
function bfsHops(adj: Map<string, Link[]>, start: string, kinds: Set<EdgeKind>): Map<string, number> {
  const dist = new Map<string, number>();
  if (!start) return dist;
  dist.set(start, 0);
  let frontier = [start];
  let d = 0;
  while (frontier.length) {
    d += 1;
    const next: string[] = [];
    for (const id of frontier) {
      const links = adj.get(id);
      if (!links) continue;
      for (const l of links) {
        if (!kinds.has(l.kind) || dist.has(l.id)) continue;
        dist.set(l.id, d);
        next.push(l.id);
      }
    }
    frontier = next;
  }
  return dist;
}

const shortName = (p: GraphPackage): string => p.name || p.importPath.split('/').pop() || p.importPath;

// ---------------------------------------------------------------------------
// Parity — prefer the measured figures in parity.json when the build produced
// them, otherwise fall back to whatever the graph's library records carry. The
// shape is read defensively so a change on the generator side degrades to the
// fallback instead of throwing.
// ---------------------------------------------------------------------------
type ParityMap = Record<string, string>;

function parityValue(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const pct = v > 0 && v <= 1 ? v * 100 : v;
    return `${Math.round(pct * 10) / 10}%`;
  }
  if (typeof v === 'string' && v.trim()) return v.trim();
  return null;
}

function parityOf(entry: unknown): string | null {
  if (!entry || typeof entry !== 'object') return parityValue(entry);
  const rec = entry as Record<string, unknown>;
  for (const key of ['parityPercent', 'percent', 'parityAfter', 'parity', 'after', 'score']) {
    const got = parityValue(rec[key]);
    if (got) return got;
  }
  return null;
}

function normalizeParity(raw: unknown): ParityMap {
  const out: ParityMap = {};
  if (!raw || typeof raw !== 'object') return out;
  const container = (raw as { libraries?: unknown }).libraries ?? raw;
  const add = (id: unknown, entry: unknown) => {
    const key = typeof id === 'string' ? id.trim().toLowerCase() : '';
    if (!key) return;
    const value = parityOf(entry);
    if (value) out[key] = value;
  };
  if (Array.isArray(container)) {
    for (const item of container) {
      if (item && typeof item === 'object') add((item as { id?: unknown }).id, item);
    }
  } else if (typeof container === 'object') {
    for (const [id, entry] of Object.entries(container as Record<string, unknown>)) add(id, entry);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Explore — search + the one all-libraries package graph.
// ---------------------------------------------------------------------------
export function Explore() {
  const router = useRouter();
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [graphLoaded, setGraphLoaded] = useState(false);
  const [live, setLive] = useState<boolean | null>(null);
  const [measuredParity, setMeasuredParity] = useState<ParityMap | null>(null);

  // Search state. `q` is what the user typed; `dq` is the debounced copy that
  // drives every derived computation, so typing never re-walks 600+ nodes.
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [backend, setBackend] = useState<SearchBackend | null>(null);
  const [cursor, setCursor] = useState(-1); // keyboard position in the hit list

  // Graph interaction state.
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<DistMode>('all');
  const [nearLimit, setNearLimit] = useState(NEAR_CAP);
  const panelRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reqId = useRef(0);
  const [currentHit, setCurrentHit] = useState<SearchHit | null>(null);
  const filter = q.trim().toLowerCase();
  const libraryResults = filter
    ? LIBS.filter(lib => [lib.name, lib.id, lib.node, lib.pkg].some(value => value.toLowerCase().includes(filter))).slice(0, 5)
    : [];

  // Load bundled graph + probe the API once. Both helpers are documented to
  // resolve rather than reject, but a .catch keeps a future regression from
  // leaving the pane stuck on "loading" with an unhandled rejection.
  useEffect(() => {
    let alive = true;
    loadFallbackGraph()
      .then((g) => {
        if (!alive) return;
        setGraph(g);
        setGraphLoaded(true);
      })
      .catch(() => {
        if (alive) setGraphLoaded(true);
      });
    hasApi()
      .then((ok) => alive && setLive(ok))
      .catch(() => alive && setLive(false));
    // Measured parity is optional: the file only exists once the generator has
    // published a browser-reachable copy. A miss is normal and falls back to the
    // parity figures the graph's library records already carry. The size guard
    // matters: the generator's full parity.json is megabytes of per-case detail,
    // which must never be pulled into the page just for one percentage.
    fetch(withBase('parity.json'))
      .then((res) => {
        const len = Number(res.headers.get('content-length') ?? 0);
        if (!res.ok || len > PARITY_MAX_BYTES) {
          void res.body?.cancel();
          return null;
        }
        return res.json();
      })
      .then((raw) => alive && setMeasuredParity(normalizeParity(raw)))
      .catch(() => alive && setMeasuredParity({}));
    return () => {
      alive = false;
    };
  }, []);

  // Debounce the query once; both the network search and the local highlight
  // computation hang off the debounced value.
  useEffect(() => {
    if (!q.trim()) {
      setDq('');
      return;
    }
    const t = setTimeout(() => setDq(q.trim()), 160);
    return () => clearTimeout(t);
  }, [q]);

  // Symbol search against the API (or the bundled index).
  useEffect(() => {
    const id = ++reqId.current;
    if (!dq) {
      setHits([]);
      setBackend(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    setHits([]);
    search(dq, HIT_CAP)
      .then((res) => {
        if (id !== reqId.current) return; // a newer query superseded this one
        setHits(res.hits);
        setBackend(res.backend);
        setSearching(false);
      })
      .catch(() => {
        // Without this the spinner would latch on forever if search() ever
        // rejects (it is documented not to, but the UI must not depend on it).
        if (id !== reqId.current) return;
        setHits([]);
        setBackend(null);
        setSearching(false);
      });
  }, [dq]);

  // Typing invalidates the keyboard position in the results list.
  useEffect(() => setCursor(-1), [q]);
  useEffect(() => {
    if (cursor >= 0) document.getElementById('xpl-hit-' + cursor)?.scrollIntoView?.({ block: 'nearest' });
  }, [cursor]);
  // "Searching…" is only honest while a query is in flight or pending.
  const pending = searching || (q.trim() !== '' && dq !== q.trim());

  const sub = useMemo(() => buildFullGraph(graph), [graph]);
  const adj = useMemo(() => buildAdjacency(sub.edges), [sub.edges]);
  const selectedPkg = useMemo(
    () => (selected ? sub.byId.get(selected) ?? null : null),
    [selected, sub.byId],
  );

  // Hop distance from the selection, computed once per (selection, mode) and
  // reused by the nodes, the edges, the legend and the panel.
  const kinds = useMemo(() => new Set(MODE_KINDS[mode]), [mode]);
  const dist = useMemo(
    () => (selected ? bfsHops(adj, selected, kinds) : new Map<string, number>()),
    [adj, selected, kinds],
  );

  // Nearest packages, ranked by hop distance then by the strength of the edge
  // that reaches them.
  const near = useMemo<NearNode[]>(() => {
    if (!selected) return [];
    const firstHop = new Map<string, Link>();
    for (const l of adj.get(selected) ?? []) {
      if (!kinds.has(l.kind)) continue;
      const cur = firstHop.get(l.id);
      if (!cur || l.weight > cur.weight) firstHop.set(l.id, l);
    }
    const out: NearNode[] = [];
    for (const [id, hops] of dist) {
      if (hops === 0) continue;
      const pkg = sub.byId.get(id);
      if (!pkg) continue;
      const link = firstHop.get(id);
      out.push({ pkg, hops, kind: link?.kind ?? null, dir: link?.dir ?? null });
    }
    out.sort((a, b) => {
      if (a.hops !== b.hops) return a.hops - b.hops;
      const aw = firstHop.get(a.pkg.id)?.weight ?? 0;
      const bw = firstHop.get(b.pkg.id)?.weight ?? 0;
      if (aw !== bw) return bw - aw;
      return shortName(a.pkg).localeCompare(shortName(b.pkg));
    });
    return out;
  }, [adj, dist, kinds, selected, sub.byId]);

  // How many packages sit on each hop ring, plus how much of the corpus the
  // selection can reach at all under the current edge filter.
  const rings = useMemo(() => {
    const counts = [0, 0, 0];
    let reachable = 0;
    for (const [, d] of dist) {
      if (d === 0) continue;
      reachable += 1;
      if (d <= counts.length) counts[d - 1] += 1;
    }
    return { counts, reachable };
  }, [dist]);

  // Packages the query highlights: any package holding a matching symbol, plus
  // any package whose own name or import path matches. Joined on importPath,
  // which is what identifies a node in the graph.
  const matched = useMemo(() => {
    const ids = new Set<string>();
    if (!dq) return ids;
    const needle = dq.toLowerCase();
    const paths = new Set(hits.map((h) => h.packageImportPath));
    for (const p of sub.nodes) {
      if (paths.has(p.importPath) || p.importPath.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle)) {
        ids.add(p.id);
      }
    }
    return ids;
  }, [dq, hits, sub.nodes]);

  const parityFor = useCallback(
    (library: string): { value: string; measured: boolean } | null => {
      const id = library.trim().toLowerCase();
      const m = measuredParity?.[id];
      if (m) return { value: m, measured: true };
      const lib = graph?.libraries.find((l) => l.id === library);
      const declared = lib?.parityAfter;
      return declared ? { value: declared, measured: false } : null;
    },
    [graph, measuredParity],
  );

  const accent = accentFor(selectedPkg?.library ?? '');

  const goLibrary = (library: string) => {
    if (library) router.push('/lib/' + encodeURIComponent(librarySlug(library)));
  };

  const pick = useCallback((id: string, opts?: { focusPanel?: boolean }) => {
    setCurrentHit(null);
    setSelected(id);
    setNearLimit(NEAR_CAP);
    if (opts?.focusPanel) requestAnimationFrame(() => panelRef.current?.focus());
  }, []);

  // Ask links to a package by its exact Go import path or to a library by
  // slug. Resolve only after the graph arrives, without blocking static export.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get('q')?.trim();
    if (query) setQ(query);
  }, []);

  useEffect(() => {
    if (!sub.nodes.length) return;
    const params = new URLSearchParams(window.location.search);
    const path = (params.get('package') || params.get('module'))?.trim();
    const library = params.get('library')?.trim();
    if (!path && !library) return;
    const root = library && sub.nodes
      .filter(p => librarySlug(p.library) === librarySlug(library))
      .sort((a, b) => a.importPath.length - b.importPath.length)[0];
    const pkg = sub.nodes.find(p => p.importPath === path || p.id === path) || root;
    if (pkg) pick(pkg.id);
    else if (!params.has('q')) setQ(path || library || '');
  }, [pick, sub.nodes]);

  // Clicking a search result highlights and focuses that package in the graph
  // rather than navigating away — the point of the search is to find it here.
  const focusHit = useCallback(
    (h: SearchHit, focusPanel = false) => {
      const node = sub.nodes.find((n) => n.importPath === h.packageImportPath);
      if (!node) {
        goLibrary(h.library); // package not in the graph (e.g. stale index)
        return;
      }
      pick(node.id, { focusPanel });
      setCurrentHit(h);
    },
    // goLibrary closes over a stable router
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pick, sub.nodes],
  );

  // Keyboard driving of the results list from the search field.
  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!hits.length || pending) {
      if (e.key === 'Escape' && q) {
        setSelected(null);
        setQ('');
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown'
        ? Math.min(hits.length - 1, cursor + 1)
        : Math.max(0, cursor - 1);
      setCursor(next);
      focusHit(hits[next]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      focusHit(hits[Math.max(0, cursor)], true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setQ('');
      setSelected(null);
      setCursor(-1);
    }
  };

  const closePanel = useCallback(() => {
    setSelected(null);
    setCurrentHit(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#view-explore .xpl-pane')?.focus({ preventScroll: true }));
  }, []);

  const apiUrl = selectedPkg && '/lib/' + encodeURIComponent(librarySlug(selectedPkg.library)) +
    '#doc/' + encodeURIComponent(selectedPkg.importPath) + '/' + encodeURIComponent(currentHit?.anchor ?? '');
  const parity = selectedPkg ? parityFor(selectedPkg.library) : null;
  return (
    <section className="view active discovery" id="view-explore">
      <header className="portal-page-head">
        <h1>Explore</h1>
        <p className="lead">
          Search for a Go package, function or type. Choose a result to see its connections and open the API reference.
        </p>
      </header>

      <div className="discovery-search">
        <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
        <label className="sr-only" htmlFor="xpl-q">Search symbols and packages</label>
        <input
          id="xpl-q"
          ref={inputRef}
          className="xpl-search-input"
          type="search"
          placeholder="Search by name or import path"
          value={q}
          onChange={(e) => { setQ(e.target.value); setSelected(null); }}
          onKeyDown={onSearchKey}
          spellCheck={false}
          autoComplete="off"
          // The implicit role of input[type=search] is searchbox, which supports
          // none of the combobox properties below (aria-expanded, aria-controls,
          // aria-autocomplete, aria-activedescendant). The markup already is the
          // ARIA 1.2 combobox pattern — the input drives the listbox at
          // #xpl-hitlist and moves a virtual cursor over its options — so name
          // the role explicitly rather than dropping the state.
          role="combobox"
          aria-expanded={!pending && hits.length > 0}
          aria-controls={q.trim() ? "xpl-hitlist" : undefined}
          aria-autocomplete="list"
          aria-activedescendant={!pending && cursor >= 0 && hits[cursor] ? `xpl-hit-${cursor}` : undefined}
          aria-describedby="xpl-search-help"
        />
        {q && (
          <button type="button" className="xpl-search-clear" onClick={() => { setQ(''); setSelected(null); inputRef.current?.focus(); }} aria-label="Clear search">
            ×
          </button>
        )}
      </div>
      <div className="discovery-meta">
        {q.trim() ? (
          <span id="xpl-search-help">Use ↑ and ↓ to preview results, Enter to view details and Esc to clear.</span>
        ) : (
          <div className="discovery-examples" id="xpl-search-help">
            <span>Try</span>
            {['Router', 'DataFrame', 'NewFigure', 'Parse'].map(term => (
              <button key={term} type="button" onClick={() => { setQ(term); setSelected(null); inputRef.current?.focus(); }}>{term}</button>
            ))}
          </div>
        )}
        <span className="discovery-service">
          {live === null ? 'Checking index…' : live && backend !== 'fallback' ? 'Live index' : 'Offline index'}
        </span>
      </div>
      {libraryResults.length > 0 && (
        <div className="discovery-examples discovery-libraries">
          <span>Libraries</span>
          {libraryResults.map(lib => (
            <NextLink prefetch={false} key={lib.id} className="eco-name" href={'/lib/' + lib.id}>
              <EcosystemIcon name={ecosystemOf(lib)} />{lib.name}
            </NextLink>
          ))}
        </div>
      )}

      {q.trim() && (
        <div className="xpl-results">
          <div className="xpl-results-hd" role="status" aria-live="polite">
            {pending ? (
              'Searching…'
            ) : (
              <>
                {hits.length === HIT_CAP ? 'Top ' : ''}{hits.length} result{hits.length === 1 ? '' : 's'}
                {matched.size > 0 && (
                  <span className="xpl-results-hl">
                    {matched.size} package{matched.size === 1 ? '' : 's'} highlighted
                  </span>
                )}
              </>
            )}
          </div>
          {!pending && hits.length === 0 && (
            <div className="discovery-empty">No symbols match “{q.trim()}”. Try a shorter name or browse the <NextLink href="/about#module-index">module index</NextLink>.</div>
          )}
          <ul className="xpl-hitlist" id="xpl-hitlist" role="listbox" aria-label="Search results">
            {!pending && hits.map((h, i) => (
              <li key={h.id} role="presentation">
                <button
                  type="button"
                  id={`xpl-hit-${i}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === cursor}
                  className={`xpl-hit${i === cursor ? ' is-cursor' : ''}`}
                  onClick={() => {
                    setCursor(i);
                    focusHit(h, true);
                  }}
                  title={`Highlight ${h.packageImportPath} on the graph`}
                >
                  <span className="xpl-hit-name">{h.name}</span>
                  <span
                    className="xpl-chip acc-text"
                    style={accentVar(SYMBOL_COLOR[h.kind] || 'var(--fg-muted)', {
                      background: (SYMBOL_COLOR[h.kind] || 'var(--fg-dim)') + '22',
                    })}
                  >
                    {h.kind}
                  </span>
                  <span className="xpl-hit-pkg">{h.packageImportPath}</span>
                  <span className="xpl-hit-lib acc-text eco-name" style={accentVar(accentFor(h.library))}>
                    <LibraryIcon library={h.library} />{h.library}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* graph summary — one graph, every package, clustered by library */}
      <div className="discovery-title">
        <h2>Package graph</h2>
        {sub.nodes.length > 0 ? (
          <span className="xpl-cap">
            {sub.nodes.length.toLocaleString()} packages across {sub.clusters.size} libraries · {sub.edges.length.toLocaleString()} connections
            {matched.size > 0 && (
              <>
                {' · '}
                <b style={{ color: 'var(--accent)' }}>
                  {matched.size} highlighted
                </b>
              </>
            )}
          </span>
        ) : (
          <span className="xpl-cap">{graphLoaded ? 'no graph data available' : 'loading…'}</span>
        )}
      </div>

      {/* announce the selection for assistive tech (not role=status: the results
          header already owns that role) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {selectedPkg
          ? `Selected ${selectedPkg.importPath}. ${rings.counts[0]} packages one hop away, ${rings.reachable} reachable over ${MODE_LABEL[mode]}.`
          : ''}
      </div>

      {sub.nodes.length > 0 && (
        <ExploreNetwork nodes={sub.nodes} edges={sub.edges} selected={selectedPkg} near={near}
          matched={matched} dependenciesOnly={mode === 'deps'} pick={pick} clear={closePanel}
          reset={() => { setQ(''); closePanel(); }} focusPanel={() => panelRef.current?.focus()}>
        {/* Details sit beside the graph on wide screens. */}
        {selectedPkg && (
          <aside
            className="xpl-panel"
            ref={panelRef}
            tabIndex={-1}
            aria-label={`Details for ${selectedPkg.importPath}`}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closePanel();
              }
            }}
          >
            <div className="xpl-panel-hd">
              <span className="xpl-node-dot" style={{ background: accent }} />
              <h3 className="xpl-panel-name">{shortName(selectedPkg)}</h3>
              <button type="button" className="xpl-panel-x" onClick={closePanel} aria-label="Close package details">
                ×
              </button>
            </div>
            <button
              type="button"
              className="xpl-panel-lib acc-text"
              style={accentVar(accentFor(selectedPkg.library))}
              onClick={() => goLibrary(selectedPkg.library)}
            >
              {selectedPkg.library} →
            </button>
            {apiUrl && <NextLink href={apiUrl} className="xpl-doc-link">
              {currentHit ? 'View ' + currentHit.name : 'Package API'} <i className="fa-solid fa-arrow-right" aria-hidden="true" />
            </NextLink>}
            <div className="xpl-panel-path">{selectedPkg.importPath}</div>
            {selectedPkg.synopsis && <p className="xpl-panel-syn">{selectedPkg.synopsis}</p>}

            <dl className="xpl-panel-facts">
              <div>
                <dt>Symbols</dt>
                <dd>{selectedPkg.symbolCount.toLocaleString()}</dd>
              </div>
              <div>
                <dt>{parity?.measured ? 'Parity (measured)' : 'Parity (declared)'}</dt>
                <dd>{parity ? parity.value : 'not reported'}</dd>
              </div>
              <div>
                <dt>Direct neighbors</dt><dd>{rings.counts[0]}</dd>
              </div>
            </dl>

            <div className="xpl-panel-sec">
              <div className="xpl-panel-sec-t">Cluster distance</div>
              <div className="xpl-modes" role="group" aria-label="Edges counted as one hop">
                {(['all', 'deps'] as DistMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`xpl-modebtn${mode === m ? ' is-on' : ''}`}
                    aria-pressed={mode === m}
                    onClick={() => { setMode(m); setNearLimit(NEAR_CAP); }}
                  >
                    {MODE_LABEL[m]}
                  </button>
                ))}
              </div>
              <p className="xpl-panel-note">
                Hop count = shortest path over{' '}
                {mode === 'all' ? 'same-library, import, reference and shared-upstream edges' : 'import, reference and shared-upstream edges (same-library links excluded)'}
                .
              </p>
              <div className="xpl-distbar">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="xpl-distcell">
                    <span className="xpl-distnum acc-text" style={accentVar(RING_COLOR[i])}>
                      {rings.counts[i]}
                    </span>
                    <span className="xpl-distlab">{i + 1} hop{i ? 's' : ''}</span>
                  </span>
                ))}
              </div>
              <p className="xpl-panel-note">
                {rings.reachable.toLocaleString()} of {Math.max(0, sub.nodes.length - 1).toLocaleString()} packages
                reachable from here.
              </p>
            </div>

            {near.length > 0 && (
              <div className="xpl-panel-sec">
                <div className="xpl-panel-sec-t">Nearest packages</div>
                <ul className="xpl-nearlist">
                  {near.slice(0, nearLimit).map((n) => (
                    <li key={n.pkg.id}>
                      <button type="button" className="xpl-near" onClick={() => pick(n.pkg.id, { focusPanel: true })} title={n.pkg.importPath}>
                        <span
                          className="xpl-near-hops acc-text"
                          style={accentVar(RING_COLOR[Math.min(n.hops - 1, RING_COLOR.length - 1)])}
                        >
                          {n.hops}
                        </span>
                        <span className="xpl-near-name">{shortName(n.pkg)}</span>
                        {n.kind && (
                          <span className="xpl-near-kind acc-text" style={accentVar(KIND_COLOR[n.kind])}>
                            {n.dir === 'in' ? '←' : '→'} {n.kind}
                          </span>
                        )}
                        <span className="xpl-near-lib acc-text" style={accentVar(accentFor(n.pkg.library))}>
                          {n.pkg.library}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {nearLimit < near.length && <button type="button" className="network-more" onClick={() => setNearLimit(nearLimit + NEAR_CAP)}>
                  Show more packages ({near.length - nearLimit} remaining)
                </button>}
              </div>
            )}
          </aside>
        )}
        </ExploreNetwork>
      )}
    </section>
  );
}
