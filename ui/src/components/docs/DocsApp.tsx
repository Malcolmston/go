'use client';

import { memo, useEffect, useMemo, useState, useCallback } from 'react';
import type { MouseEvent } from 'react';
import type { DocIndex } from '../../docs/types';
import { PackageNav } from './PackageNav';
import { docHref } from './SummaryTable';
import { PackageView, type PackageViewProps } from './PackageView';
import { SymbolSearch, buildIndex } from './SymbolSearch';
import { docArray } from './docArray';
import './godoc.css';

export interface DocsAppProps {
  // Provide the docs data directly…
  index?: DocIndex;
  // …or a URL to fetch a doc.json from (used when index is omitted).
  url?: string;
  // Optional title shown as the header brand (defaults to the module short name).
  title?: string;
  // Whether package selection is reflected in location.hash (#pkg/<importPath>).
  // Defaults to true (the standalone per-library docs sites are hash-routable).
  // A host that already owns the hash — e.g. the /go aggregator, whose tabs are
  // hash-routed — passes false so the renderer keeps package selection in local
  // state and does not fight the host router.
  hashRouting?: boolean;
  // Render only the reference inside a host library tab. Its qualified
  // #doc/<package>/<anchor> links take precedence over standalone routing.
  embedded?: boolean;
  // Supply the host's code renderer without requiring Ace in standalone docs.
  exampleRenderer?: PackageViewProps['exampleRenderer'];
  // Optional local symbol search endpoint (the aggregator's /api/search)
  // and the current library id. When set, the header symbol search queries the
  // backend (scoped to `library`) and falls back to the local index on failure or
  // where the endpoint is absent (GitHub Pages, standalone per-library sites).
  searchEndpoint?: string;
  library?: string;
}

const PKG_PREFIX = 'pkg/';

// A single package may have over a thousand exports. Keep its markup intact
// while updating the current URL, selection and scroll target.
const EmbeddedPackage = memo(PackageView);

function readHashPkg(): string | null {
  if (typeof location === 'undefined') return null;
  const h = location.hash.replace(/^#/, '');
  if (!h.startsWith(PKG_PREFIX)) return null;
  try {
    return decodeURIComponent(h.slice(PKG_PREFIX.length));
  } catch {
    return null;
  }
}

// The header brand shows the module's short name (its final path segment), e.g.
// "github.com/acme/cache" -> "cache". Falls back to the whole string if unsplit.
function shortModule(m: string): string {
  if (typeof m !== 'string' || !m) return 'docs';
  const parts = m.split('/').filter(Boolean);
  return parts[parts.length - 1] || m;
}

// DocsApp is the top-level API-docs renderer. It renders the Javadoc-style
// shell — a blue header bar (brand + nav + symbol search), a breadcrumb, and a
// two-column body (package sidebar + package documentation main). Selection is
// hash-routable by import path (#pkg/<importPath>) when hashRouting is on.
// Pass `index` directly, or a `url` to fetch a doc.json.
export function DocsApp({ index, url, title, hashRouting: routePackages = true, searchEndpoint, library, embedded = false, exampleRenderer }: DocsAppProps) {
  const hashRouting = routePackages && !embedded;
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<DocIndex | null>(index ?? null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<string>('');
  // The symbol anchor the breadcrumb should reflect when hashRouting is off (when
  // it is on, the location hash is authoritative). Set by search/pick.
  const [activeSym, setActiveSym] = useState<string | null>(null);
  // A pending `sym-…` element id to scroll into view after the next render.
  const [pendingScroll, setPendingScroll] = useState<string | null>(null);
  // Header nav toggles: Index (jump-list of every package) and Help.
  const [indexOpen, setIndexOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Mirror of location.hash so the breadcrumb can reflect a `#sym-…` anchor.
  const [hash, setHash] = useState<string>(() =>
    typeof location !== 'undefined' ? location.hash : '',
  );

  useEffect(() => {
    if (index) {
      setData(index);
      setError(null);
      return;
    }
    if (!url) {
      setData(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setData(null);
    setError(null);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: DocIndex) => {
        if (!json || typeof json !== 'object' || Array.isArray(json) || typeof json.module !== 'string') {
          throw new Error('malformed documentation index');
        }
        if (!cancelled) setData(json);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e?.message ?? e));
      });
    return () => {
      cancelled = true;
    };
  }, [index, url, retry]);

  const packages = useMemo(() => docArray(data?.packages), [data]);

  // Keep the active package in sync. When hashRouting is on, the location hash
  // (#pkg/<importPath>) is the source of truth; otherwise selection lives purely
  // in local state and we just default to the first package once data arrives.
  useEffect(() => {
    if (packages.length === 0) return;
    if (!hashRouting) {
      setActive((cur) => (cur && packages.some((p) => p.importPath === cur) ? cur : packages[0].importPath));
      return;
    }
    const sync = () => {
      const fromHash = readHashPkg();
      if (fromHash && packages.some((p) => p.importPath === fromHash)) {
        setActive(fromHash);
      } else {
        setActive((cur) => (cur && packages.some((p) => p.importPath === cur) ? cur : packages[0].importPath));
      }
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, hashRouting]);

  // Embedded docs support deep links from global search, including the
  // package-qualified form (which disambiguates duplicate symbol names).
  useEffect(() => {
    if (hashRouting || !packages.length || typeof window === 'undefined') return;
    const sync = () => {
      const raw = window.location.hash.slice(1);
      if (embedded && raw === 'api') {
        setActive(packages[0].importPath);
        setPendingScroll(null);
        return;
      }
      let packagePath = '';
      let anchor = '';
      try {
        if (raw.startsWith('doc/')) {
          const parts = raw.slice(4).split('/');
          packagePath = decodeURIComponent(parts[0] || '');
          anchor = decodeURIComponent(parts[1] || '');
        } else if (raw.startsWith('sym-')) {
          anchor = decodeURIComponent(raw);
        } else return;
      } catch { return; }
      const pkg = packages.find(p => p.importPath === packagePath);
      if (embedded && pkg && (!anchor || anchor.startsWith('api-'))) {
        setActive(pkg.importPath);
        setPendingScroll(anchor || 'api-packages');
        return;
      }
      const entries = buildIndex(pkg ? [pkg] : packages);
      const hit = entries.find(e => (!packagePath || e.importPath === packagePath) &&
        (e.anchorId === anchor || (anchor.startsWith('sym-') &&
          (e.kind === 'const' || e.kind === 'var') && e.label.split(', ').includes(anchor.slice(4)))));
      const target = hit?.importPath || packagePath;
      if (!packages.some(p => p.importPath === target)) return;
      setActive(target);
      setActiveSym(hit?.anchorId || null);
      if (hit) setPendingScroll(hit.anchorId);
      else if (embedded && anchor.startsWith('sym-')) setPendingScroll(anchor);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [packages, hashRouting, embedded]);

  // Track the raw hash so the breadcrumb can show a `#sym-…` anchor segment.
  useEffect(() => {
    if (embedded || typeof window === 'undefined') return;
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [embedded]);

  // Scroll a freshly-selected symbol into view once its package has rendered.
  // Two rAFs so the new <main> subtree is laid out before we measure it.
  useEffect(() => {
    if (!pendingScroll || typeof document === 'undefined') return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const el = document.getElementById(pendingScroll);
        if (el) el.scrollIntoView?.({ behavior: embedded ? 'auto' : 'smooth', block: 'start' });
        setPendingScroll(null);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [pendingScroll, active, embedded]);

  // Select a package. With hashRouting on the hash is authoritative; otherwise we
  // update local state directly.
  const select = useCallback((importPath: string) => {
    if (hashRouting && typeof location !== 'undefined') {
      location.hash = PKG_PREFIX + importPath;
    }
    setActive(importPath);
  }, [hashRouting]);

  // Package selection from the sidebar / index list also clears any active symbol
  // so the breadcrumb collapses back to module › package.
  const selectPkg = useCallback((importPath: string) => {
    setActiveSym(null);
    select(importPath);
  }, [select]);

  // Called by SymbolSearch: jump to a symbol in some package, then scroll to it.
  const onPick = useCallback((importPath: string, anchorId: string) => {
    setActive(importPath);
    if (hashRouting && typeof location !== 'undefined') {
      // Put the symbol anchor in the hash: the breadcrumb reflects it and the
      // package-sync effect keeps the (now-updated) active package because the
      // hash is not a #pkg/ route.
      location.hash = anchorId;
    } else {
      setActiveSym(anchorId);
    }
    setIndexOpen(false);
    setHelpOpen(false);
    setPendingScroll(anchorId);
  }, [hashRouting]);

  const current = useMemo(
    () => packages.find((p) => p.importPath === active) ?? packages[0],
    [packages, active],
  );

  // The symbol segment for the breadcrumb: from the hash when hashRouting, else
  // from local state. anchorId is `sym-<name>`; strip the prefix for display.
  const symId = useMemo(() => {
    const raw = hash.replace(/^#/, '');
    if (!hashRouting && activeSym) return activeSym;
    if (raw.startsWith('sym-')) return raw;
    return null;
  }, [hash, hashRouting, activeSym]);
  const symLabel = symId ? symId.replace(/^sym-/, '') : null;

  if (embedded) {
    // Native hash changes preserve browser history. A second click on the
    // same link has no hashchange, so repeat its scroll here.
    function navigate(importPath: string, anchor?: string) {
      const href = docHref(importPath, anchor);
      if (location.hash === href) setPendingScroll(anchor || 'api-packages');
      else location.hash = href;
    }
    function repeatLink(event: MouseEvent<HTMLDivElement>) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#doc/"]');
      if (link && link.hash === location.hash) {
        event.preventDefault();
        setPendingScroll(decodeURIComponent(link.hash.split('/')[2]));
      }
    }

    return (
      <div className="gd-root gd-embedded" onClick={repeatLink}>
        {error ? (
          <div className="gd-status" role="alert">
            <span>Could not load the API reference.</span>
            <button type="button" onClick={() => setRetry(n => n + 1)}>Try again</button>
          </div>
        ) : !data || !current ? (
          <p className="gd-status" role="status">
            {!data && url ? 'Loading API reference…' : 'No packages are documented for this library yet.'}
          </p>
        ) : (
          <>
            <div className="gd-tools" id="api-packages">
              <SymbolSearch packages={packages} includePackages={packages.length > 1}
                onPick={navigate} searchEndpoint={searchEndpoint} library={library} />
              {current !== packages[0] && <a href="#api" className="gd-return">Back to main package</a>}
            </div>
            <EmbeddedPackage key={current.importPath} pkg={current} embedded exampleRenderer={exampleRenderer} />
          </>
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div className="gd-root docs-shell">
        <p className="docs-error" role="alert">
          Failed to load documentation: {error}
        </p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="gd-root docs-shell">
        <p className="docs-loading">{url ? 'Loading documentation…' : 'No documentation available.'}</p>
      </div>
    );
  }

  const brand = title ?? shortModule(data.module);
  const firstPkg = packages[0];

  const onOverview = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setIndexOpen(false);
    setHelpOpen(false);
    setActiveSym(null);
    if (firstPkg) selectPkg(firstPkg.importPath);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onPackage = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setIndexOpen(false);
    setHelpOpen(false);
    setActiveSym(null);
    if (current) selectPkg(current.importPath);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onIndex = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setHelpOpen(false);
    setIndexOpen((v) => !v);
  };

  const onHelp = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setIndexOpen(false);
    setHelpOpen((v) => !v);
  };

  return (
    <div className="gd-root docs-shell">
      <header className="gd-header">
        <div className="gd-header-brand">
          {brand}
          <span className="gd-header-ver"> API Reference</span>
        </div>
        <nav className="gd-header-nav" aria-label="Primary">
          <a
            className="gd-header-link"
            href={firstPkg ? `#${PKG_PREFIX}${firstPkg.importPath}` : '#'}
            onClick={onOverview}
          >
            Overview
          </a>
          <a
            className="gd-header-link active"
            href={current ? `#${PKG_PREFIX}${current.importPath}` : '#'}
            onClick={onPackage}
          >
            Package
          </a>
          <a
            className={`gd-header-link${indexOpen ? ' active' : ''}`}
            href="#index"
            aria-expanded={indexOpen}
            aria-controls="gd-index-panel"
            onClick={onIndex}
          >
            Index
          </a>
          <a
            className={`gd-header-link${helpOpen ? ' active' : ''}`}
            href="#help"
            aria-expanded={helpOpen}
            aria-controls="gd-help-panel"
            onClick={onHelp}
          >
            Help
          </a>
        </nav>
        <SymbolSearch packages={packages} onPick={onPick} searchEndpoint={searchEndpoint} library={library} />
      </header>

      {indexOpen ? (
        <div className="gd-index-panel" id="gd-index-panel">
          <ul className="gd-index-list">
            {packages.map((p) => (
              <li key={p.importPath}>
                <a
                  className={`gd-index-item${p.importPath === current?.importPath ? ' active' : ''}`}
                  href={`#${PKG_PREFIX}${p.importPath}`}
                  onClick={(e) => {
                    e.preventDefault();
                    setIndexOpen(false);
                    selectPkg(p.importPath);
                    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <span className="gd-index-name">{p.name}</span>
                  <span className="gd-index-path">{p.importPath}</span>
                </a>
              </li>
            ))}
            {packages.length === 0 ? <li className="gd-search-empty">No packages.</li> : null}
          </ul>
        </div>
      ) : null}

      {helpOpen ? (
        <div className="gd-help-panel" id="gd-help-panel">
          <p>
            Browse packages in the left sidebar; open one to reveal its exported
            symbols. Use <b>Search symbols</b> in the header to jump straight to a
            type, function, method, constant, or variable — arrow keys move through
            matches, <b>Enter</b> opens one, <b>Esc</b> dismisses. <b>Overview</b>
            {' '}returns to the first package, <b>Index</b> lists every package, and
            symbol links are shareable in-page anchors.
          </p>
        </div>
      ) : null}

      <nav className="gd-breadcrumb" aria-label="Breadcrumb">
        <span className="gd-crumb">{data.module}</span>
        {current ? (
          <>
            <span className="gd-crumb-sep">›</span>
            <span className={symLabel ? 'gd-crumb' : 'gd-crumb-cur'}>{current.name}</span>
          </>
        ) : null}
        {symLabel ? (
          <>
            <span className="gd-crumb-sep">›</span>
            <span className="gd-crumb-cur">{symLabel}</span>
          </>
        ) : null}
      </nav>

      <div className="gd-body">
        <aside className="gd-sidebar">
          <PackageNav packages={packages} active={current?.importPath ?? ''} onSelect={selectPkg} />
        </aside>
        <main className="gd-main">
          {current ? <PackageView pkg={current} /> : <p className="muted">No packages.</p>}
        </main>
      </div>
    </div>
  );
}
