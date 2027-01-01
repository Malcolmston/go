'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { DocPackage, DocValue, DocFunc, DocType } from '../../docs/types';
import { docArray } from './docArray';

export interface SymbolSearchProps {
  packages: DocPackage[];
  // Embedded references use a single search field for packages and exports.
  includePackages?: boolean;
  // A package hit uses an empty anchorId. Symbols keep their `sym-…` ids.
  onPick: (importPath: string, anchorId: string) => void;
  // Optional local symbol search endpoint (the aggregator's /api/search).
  // When set, typing queries it (scoped to `library`) for typo-tolerant,
  // doc-content matching; on any failure — or where the endpoint doesn't exist
  // (GitHub Pages static export, standalone per-library sites) — it falls back to
  // the local in-memory index below, so search always works.
  searchEndpoint?: string;
  // The current library id, used to scope backend results to this library's docs.
  library?: string;
}

// A raw hit from GET /api/search (shared SearchHit contract).
interface SearchHit {
  name?: string;
  kind?: string;
  packageImportPath?: string;
  library?: string;
  signature?: string;
  anchor?: string;
}

// The additive shape of the GET /api/search JSON response. Only the fields the
// UI consumes are typed here; every field is optional so an older backend (or a
// static export with no endpoint at all) never breaks the client. `matchedTerms`
// is the set of lowercased query tokens the backend matched — the UI highlights
// their occurrences client-side (never server-rendered HTML), per the contract.
interface SearchResponse {
  hits?: SearchHit[];
  matchedTerms?: string[];
}

const KINDS: Record<SymbolKind, true> = {
  type: true, interface: true, func: true, method: true, const: true, var: true,
};

// hitToEntry maps a backend SearchHit onto the local IndexEntry shape so the
// dropdown and onPick navigation are identical whether results come from the
// backend or the local index. Package-level hits (no symbol anchor) are dropped.
function hitToEntry(h: SearchHit): IndexEntry | null {
  const anchor = typeof h.anchor === 'string' ? h.anchor : '';
  if (!anchor.startsWith('sym-')) return null;
  const importPath = h.packageImportPath ?? '';
  if (!importPath) return null;
  const label = anchor.slice(4) || h.name || '';
  const raw = (h.kind ?? '') as SymbolKind;
  const kind: SymbolKind = raw === 'type' && /\binterface\b/.test(h.signature ?? '')
    ? 'interface'
    : KINDS[raw] ? raw : 'func';
  return { label, kind, importPath, anchorId: anchor, pkgName: importPath.split('/').filter(Boolean).pop() ?? '' };
}

// The kinds a searchable symbol can have. These drive the little kind chip shown
// on each result row (gd-search-item-kind).
type SymbolKind = 'type' | 'interface' | 'func' | 'method' | 'const' | 'var';

// Single-letter glyph shown in the kind chip, and a human label for a11y/title.
type SearchEntry = Omit<IndexEntry, 'kind'> & { kind: SymbolKind | 'package' };
const KIND_LETTER: Record<SearchEntry['kind'], string> = {
  package: 'P',
  type: 'T',
  interface: 'I',
  func: 'F',
  method: 'M',
  const: 'C',
  var: 'V',
};
const KIND_LABEL: Record<SearchEntry['kind'], string> = {
  package: 'package',
  type: 'type',
  interface: 'interface',
  func: 'function',
  method: 'method',
  const: 'constant',
  var: 'variable',
};

// The order kind-filter chips are rendered in, and the order selected kinds are
// serialized into the `kind` query param — matches the backend contract's list
// (func,type,method,interface,const,var). All six are valid `kind` values.
const KIND_ORDER: SymbolKind[] = ['func', 'type', 'method', 'interface', 'const', 'var'];

// escapeRegExp neutralizes regex metacharacters so a matched term containing
// them (e.g. a symbol like "C++"-ish tokens, or a dotted "LRU.Get") is treated
// literally when we build the highlight matcher.
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// tokenizeQuery mirrors the backend's bm25 tokenizer closely enough for
// highlighting: split on non-alphanumerics, lowercase, drop empties. Used for
// the local-fallback highlight when there is no backend `matchedTerms`.
function tokenizeQuery(q: string): string[] {
  return q.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
}

// highlight wraps every case-insensitive occurrence of any `terms` in `text` in
// a <mark>, returning React nodes (never dangerouslySetInnerHTML). Terms are
// regex-escaped and longest-first so overlapping tokens prefer the longer match.
function highlight(text: string, terms: string[]): ReactNode {
  const parts = Array.from(new Set(terms.map((t) => t.toLowerCase()).filter(Boolean)))
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  if (parts.length === 0) return text;
  const re = new RegExp(`(${parts.join('|')})`, 'gi');
  const segments = text.split(re);
  // String.split with a capturing group yields matched delimiters at odd indices.
  return segments.map((seg, i) =>
    i % 2 === 1
      ? <mark key={i} className="gd-search-mark">{seg}</mark>
      : seg,
  );
}

// A flat, searchable entry for one exported symbol. Shape is fixed by the
// contract: { label, kind, importPath, anchorId, pkgName }.
interface IndexEntry {
  label: string;
  kind: SymbolKind;
  importPath: string;
  anchorId: string;
  pkgName: string;
}

// Anchor-id scheme (must match PackageNav / PackageView and the shared contract):
//   value (const/var group): sym-<names[0]>
//   func / constructor:       sym-<funcName>
//   type:                     sym-<TypeName>
//   method:                   sym-<recvBase>.<methodName>
//     where recvBase = recv without leading '*' and without any `[...]` params,
//     e.g. recv "*LRU[K,V]", name "Get" -> "sym-LRU.Get".
function recvBase(recv: string): string {
  return recv.replace(/^\*/, '').replace(/\[.*$/, '');
}

function valueId(v: DocValue): string {
  return `sym-${v.names[0] ?? 'value'}`;
}

function funcId(fn: DocFunc): string {
  return fn.recv ? `sym-${recvBase(fn.recv)}.${fn.name}` : `sym-${fn.name}`;
}

function typeId(t: DocType): string {
  return `sym-${t.name}`;
}

// isInterface reports whether a type declaration is an interface (chip I) rather
// than a plain type/struct (chip T), matching PackageNav's detection: look for
// the `interface` keyword in the signature.
function isInterface(t: DocType): boolean {
  return /\binterface\b/.test(t.signature);
}

// buildIndex flattens every exported symbol across all packages into a single
// searchable list. Order is stable and mirrors the sidebar: package consts,
// vars, then each type (with its scoped constructors/methods), then funcs.
export function buildIndex(packages: DocPackage[]): IndexEntry[] {
  const out: IndexEntry[] = [];

  for (const pkg of docArray(packages)) {
    const importPath = pkg.importPath;
    const pkgName = pkg.name;

    for (const c of docArray(pkg.consts)) {
      out.push({
        label: c.names.join(', '),
        kind: 'const',
        importPath,
        anchorId: valueId(c),
        pkgName,
      });
    }
    for (const v of docArray(pkg.vars)) {
      out.push({
        label: v.names.join(', '),
        kind: 'var',
        importPath,
        anchorId: valueId(v),
        pkgName,
      });
    }
    for (const t of docArray(pkg.types)) {
      out.push({
        label: t.name,
        kind: isInterface(t) ? 'interface' : 'type',
        importPath,
        anchorId: typeId(t),
        pkgName,
      });
      // Type-scoped constructors return the type; index them as funcs.
      for (const fn of docArray(t.funcs)) {
        out.push({
          label: fn.name,
          kind: 'func',
          importPath,
          anchorId: funcId(fn),
          pkgName,
        });
      }
      // Methods are named "<Type>.<Method>" and anchor to sym-<recvBase>.<name>.
      for (const m of docArray(t.methods)) {
        out.push({
          label: `${recvBase(m.recv ?? t.name)}.${m.name}`,
          kind: 'method',
          importPath,
          anchorId: funcId(m),
          pkgName,
        });
      }
    }
    for (const fn of docArray(pkg.funcs)) {
      out.push({
        label: fn.name,
        kind: 'func',
        importPath,
        anchorId: funcId(fn),
        pkgName,
      });
    }
  }

  return out;
}

const MAX_RESULTS = 12;

// rank scores a matching entry: prefix matches on the symbol name rank first,
// then any name substring match, then package-only matches. Lower is better.
function rank(entry: IndexEntry, q: string): number {
  const label = entry.label.toLowerCase();
  if (label.startsWith(q)) return 0;
  // A method's own name after the "Type." prefix — treat a prefix hit there as
  // nearly as good as a leading prefix so "Get" surfaces "LRU.Get".
  const dot = label.indexOf('.');
  if (dot >= 0 && label.slice(dot + 1).startsWith(q)) return 1;
  if (label.includes(q)) return 2;
  return 3; // matched only on the package name/path
}

// SymbolSearch is the header search box. It builds a memoized flat index of every
// exported symbol and, as the user types, shows a ranked dropdown of matches.
// Choosing one (click, or keyboard Enter) calls onPick(importPath, anchorId).
export function SymbolSearch({ packages, onPick, searchEndpoint, library, includePackages = false }: SymbolSearchProps) {
  const index = useMemo(() => buildIndex(packages), [packages]);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Backend (Elasticsearch/BM25) results for the current query. null means "no
  // backend answer yet / unavailable" — the local index is used until it lands.
  // Carries the backend's `matchedTerms` alongside the entries so the dropdown
  // highlights exactly what the backend matched (falls back to query tokens).
  const [remote, setRemote] = useState<{ entries: IndexEntry[]; matchedTerms: string[] } | null>(null);
  // Active kind filter. Empty set = all kinds (no `kind` param sent). Toggling a
  // chip scopes both the local index and the backend query to those kinds.
  const [kinds, setKinds] = useState<Set<SymbolKind>>(() => new Set());

  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // The dropdown is positioned fixed (anchored under the input) so it is never
  // clipped by the header's horizontal-scroll overflow. Recomputed while open.
  const [anchor, setAnchor] = useState<{ left: number; top: number; width: number } | null>(null);

  const q = query.trim().toLowerCase();

  // Serialized, stable form of the active kinds. '' means "all kinds" (send no
  // `kind` param). Used both as the query-param value and as an effect/memo dep
  // so a Set identity change alone never triggers redundant work.
  const kindParam = useMemo(
    () => KIND_ORDER.filter((k) => kinds.has(k)).join(','),
    [kinds],
  );

  const localResults = useMemo(() => {
    if (!q) return [] as IndexEntry[];
    const matched = index.filter(
      (e) =>
        (kinds.size === 0 || kinds.has(e.kind)) &&
        (e.label.toLowerCase().includes(q) ||
          e.pkgName.toLowerCase().includes(q) ||
          e.importPath.toLowerCase().includes(q)),
    );
    matched.sort((a, b) => {
      const ra = rank(a, q);
      const rb = rank(b, q);
      if (ra !== rb) return ra - rb;
      // Shorter labels first (closer match), then alphabetical for stability.
      if (a.label.length !== b.label.length) return a.label.length - b.label.length;
      return a.label.localeCompare(b.label);
    });
    return matched.slice(0, MAX_RESULTS);
  }, [index, q, kinds]);

  // Query the Elasticsearch-backed endpoint (debounced), scoped to this library.
  // Reset to the local index on each keystroke so results appear instantly, then
  // swap in the backend hits when they arrive. Any failure keeps the local list.
  useEffect(() => {
    setRemote(null);
    if (!searchEndpoint || !q) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      const u = `${searchEndpoint}?q=${encodeURIComponent(query.trim())}&first=${MAX_RESULTS}` +
        (library ? `&library=${encodeURIComponent(library)}` : '') +
        (kindParam ? `&kind=${encodeURIComponent(kindParam)}` : '');
      fetch(u, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: SearchResponse) => {
          const hits = Array.isArray(j?.hits) ? j.hits : [];
          const entries = hits.map(hitToEntry).filter((e): e is IndexEntry => e !== null);
          const matchedTerms = Array.isArray(j?.matchedTerms) ? j.matchedTerms : [];
          if (entries.length > 0) setRemote({ entries: entries.slice(0, MAX_RESULTS), matchedTerms });
        })
        .catch(() => { /* keep the local fallback */ });
    }, 160);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, query, searchEndpoint, library, kindParam]);

  // Prefer backend hits when present; otherwise the instant local matches.
  const symbols = remote && remote.entries.length > 0 ? remote.entries : localResults;
  // Include packages from the current index even when they have no exports or
  // the remote search only returns symbols. A full import path wins ties.
  const results = useMemo<SearchEntry[]>(() => {
    if (!includePackages || !q || kindParam) return symbols;
    const packageName = (pkg: DocPackage) => pkg.name || pkg.importPath.split('/').pop() || pkg.importPath;
    const matches = packages.filter(pkg =>
      packageName(pkg).toLowerCase().includes(q) || pkg.importPath.toLowerCase().includes(q));
    if (!matches.length) return symbols;
    const priority = (pkg: DocPackage) =>
      pkg.importPath.toLowerCase() === q ? 0 : packageName(pkg).toLowerCase() === q ? 1 : 2;
    const paths = matches.sort((a, b) => priority(a) - priority(b) || a.importPath.length - b.importPath.length)
      .slice(0, 3).map((pkg): SearchEntry => ({
        label: packageName(pkg), kind: 'package', importPath: pkg.importPath, pkgName: packageName(pkg), anchorId: '',
      }));
    const first = symbols.findIndex(symbol => !symbol.label.toLowerCase().startsWith(q));
    const insertAt = Math.min(first < 0 ? symbols.length : first, MAX_RESULTS - paths.length);
    return [...symbols.slice(0, insertAt), ...paths, ...symbols.slice(insertAt)].slice(0, MAX_RESULTS);
  }, [includePackages, q, kindParam, packages, symbols]);
  const searchLabel = includePackages ? 'Search symbols and packages' : 'Search symbols';
  const activeIndex = Math.min(active, Math.max(0, results.length - 1));
  // Terms to highlight: the backend's matched tokens when backend hits are shown,
  // else the local query tokens so highlighting works offline / on static sites.
  const highlightTerms = remote && remote.entries.length > 0 ? remote.matchedTerms : tokenizeQuery(q);

  // Keep the active row in bounds and reset to the top whenever the result set
  // changes — either the query or the active kind filter.
  useEffect(() => {
    setActive(0);
  }, [q, kindParam]);

  // Scroll the active row into view as the user arrows through the list.
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const row = menu.querySelector<HTMLElement>('.gd-search-item.active');
    if (row) row.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open]);

  useEffect(() => {
    return () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    };
  }, []);

  // While the menu is open, track the input's viewport rect so the fixed-position
  // dropdown stays anchored under it as the header scrolls or the window resizes.
  const showMenu = open && q.length > 0;
  useEffect(() => {
    if (!showMenu) return;
    const update = () => {
      const el = inputRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      // Respect the menu's 320px min-width, but clamp so it never overflows the
      // viewport horizontally (e.g. on a narrow phone where the input is small).
      const vw = typeof window !== 'undefined' ? window.innerWidth : r.width;
      const width = Math.min(Math.max(r.width, 320), vw - 16);
      const left = Math.min(Math.max(8, r.left), vw - width - 8);
      setAnchor({ left, top: r.bottom, width });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [showMenu]);

  // Toggle a kind in/out of the active filter. Selecting none = all kinds.
  const toggleKind = useCallback((k: SymbolKind) => {
    setKinds((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
  }, []);

  const pick = useCallback(
    (entry: SearchEntry) => {
      onPick(entry.importPath, entry.anchorId);
      setQuery('');
      setOpen(false);
      setActive(0);
    },
    [onPick],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        // First Escape closes the menu; if already closed, clear the query.
        if (open && results.length > 0) {
          setOpen(false);
        } else {
          setQuery('');
          setOpen(false);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        if (results.length === 0) return;
        e.preventDefault();
        setOpen(true);
        setActive((i) => (Math.min(i, results.length - 1) + 1) % results.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (results.length === 0) return;
        e.preventDefault();
        setOpen(true);
        setActive((i) => (Math.min(i, results.length - 1) - 1 + results.length) % results.length);
        return;
      }
      if (e.key === 'Enter') {
        if (open && results.length > 0) {
          e.preventDefault();
          const chosen = results[activeIndex] ?? results[0];
          if (chosen) pick(chosen);
        }
      }
    },
    [open, results, activeIndex, pick],
  );

  const onFocus = useCallback(() => {
    if (blurTimer.current) {
      clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
    if (query.trim()) setOpen(true);
  }, [query]);

  const onBlur = useCallback(() => {
    // Delay closing so a click on a result row registers before unmount.
    if (blurTimer.current) clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => setOpen(false), 150);
  }, []);

  return (
    <div className="gd-search">
      <span className="gd-search-ico" aria-hidden="true">
        ⌕
      </span>
      <input
        ref={inputRef}
        type="search"
        className="gd-search-input"
        placeholder={searchLabel}
        value={query}
        role="combobox"
        aria-expanded={showMenu}
        aria-autocomplete="list"
        aria-controls={showMenu ? "gd-search-listbox" : undefined}
        aria-activedescendant={showMenu && results.length > 0 ? "gd-search-opt-" + activeIndex : undefined}
        aria-label={searchLabel}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      />

      {showMenu ? (
        <div
          className="gd-search-menu"
          id="gd-search-menu"
          ref={menuRef}
          style={anchor ? { position: 'fixed', left: anchor.left, top: anchor.top, width: anchor.width, minWidth: anchor.width, right: 'auto' } : undefined}
        >
          <div className="gd-search-filters" role="group" aria-label="Filter results by kind">
            {KIND_ORDER.map((k) => {
              const on = kinds.has(k);
              return (
                <button
                  key={k}
                  type="button"
                  className={`gd-search-filter${on ? ' active' : ''}`}
                  data-kind={k}
                  aria-pressed={on}
                  title={`${on ? 'Hide' : 'Show only'} ${KIND_LABEL[k]}s`}
                  // preventDefault on mouseDown keeps input focus so the menu's
                  // blur timer doesn't close the dropdown when a chip is clicked.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleKind(k)}
                >
                  <span className="gd-search-filter-kind" data-kind={k} aria-hidden="true">
                    {KIND_LETTER[k]}
                  </span>
                  <span className="gd-search-filter-label">{KIND_LABEL[k]}</span>
                </button>
              );
            })}
          </div>
          <div id="gd-search-listbox" role="listbox" aria-label={includePackages ? 'Symbol and package matches' : 'Symbol matches'}>
            {results.length > 0 ? (
              results.map((entry, i) => {
                const isActive = i === activeIndex;
                return (
                  <div
                    key={`${entry.importPath}#${entry.anchorId}`}
                    className={`gd-search-item${isActive ? ' active' : ''}`}
                    role="option"
                    id={"gd-search-opt-" + i}
                    aria-selected={isActive}
                    // mouseDown fires before the input's blur, so the pick lands
                    // even though blur would otherwise close the menu first.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(entry);
                    }}
                    onMouseEnter={() => setActive(i)}
                  >
                    <span
                      className="gd-search-item-kind"
                      data-kind={entry.kind}
                      title={KIND_LABEL[entry.kind]}
                      aria-label={KIND_LABEL[entry.kind]}
                    >
                      {KIND_LETTER[entry.kind]}
                    </span>
                    <span className="gd-search-item-label">{highlight(entry.label, highlightTerms)}</span>
                    <span className="gd-search-item-path">{highlight(entry.importPath, highlightTerms)}</span>
                  </div>
                );
              })
            ) : (
              <div className="gd-search-empty" role="status">No matches for “{query.trim()}”.</div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SymbolSearch;
