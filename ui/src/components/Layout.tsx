'use client';

import { Fragment, useEffect, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import { ThemeToggle } from './ThemeToggle';

export interface Tab {
  id: string;
  label: string;
  dot?: string;
  origin?: string;
  href?: string;
  external?: boolean;
  section?: string; // Optional navigation grouping
  icon?: string; // Font Awesome classes, e.g. 'fa-solid fa-house'
}

export interface Brand {
  title: string;
  sub: string;
  initials?: string;
  href?: string;
}

export interface LayoutProps {
  brand: Brand;
  tabs: Tab[];
  active: string;
  onNav: (id: string) => void;
  github?: string;
  renderOriginIcon?: (origin: string) => ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}

// Layout renders the sticky glass nav (brand, tab bar, theme + GitHub buttons,
// mobile menu) and a footer. `tabs` is [{ id, label, dot? }]. `brand` is
// { title, sub, initials, href }. `github` is the primary repo URL.
export function Layout({ brand, tabs, active, onNav, github, renderOriginIcon, footer, children }: LayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sections = tabs.filter(t => !t.dot);
  const libraries = tabs.filter(t => t.dot);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const term = query.trim().toLowerCase();
  const groups = new Map<string, Tab[]>();
  for (const item of libraries) {
    const key = item.origin ?? '';
    if (term && !(item.label + ' ' + key).toLowerCase().includes(term)) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  const origins = Array.from(groups.keys()).filter(Boolean);
  const allClosed = origins.every(name => collapsed.includes(name));
  // Navigation is immediate; avoid a canvas animation on every link click.
  const nav = useCallback((id: string) => {
    setMenuOpen(false);
    if (id !== active) onNav(id);
  }, [onNav, active]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Legacy hash links still route through the router.
  // Only page-changing links route — in-page anchors and external/new-tab links
  // fall through to the browser untouched.
  useEffect(() => {
    const tabIds = new Set(tabs.filter(t => !t.external).map((t) => t.id));
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (!a) return;
      if (a.target === '_blank' || a.hasAttribute('download')) return;
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('#') || href.length < 2) return;
      const id = href.slice(1);
      if (!tabIds.has(id)) return;      // in-page anchor (not a tab) → leave alone
      e.preventDefault();
      if (id === active) return;         // already here → nothing to do
      nav(id);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [tabs, active, nav]);

  const renderTab = (t: Tab) => (
    <a key={t.id} className={`tab${active === t.id ? ' active' : ''}`} href={t.href ?? `#${t.id}`}
      target={t.external ? '_blank' : undefined}
      rel={t.external ? 'noopener noreferrer' : undefined}
      data-origin={t.origin}
      style={t.origin ? { '--origin': t.dot } as React.CSSProperties : undefined}
      aria-current={active === t.id ? 'page' : undefined}
      onClick={(e) => {
        if (t.external) { setMenuOpen(false); return; }
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        nav(t.id);
      }}>
      {t.icon ? <i className={`tab-ico ${t.icon}`} aria-hidden="true" /> : t.dot && <span className="dot" style={{ background: t.dot }} />}
      <span>{t.label}</span>
      {t.external && <i className="fa-solid fa-arrow-up-right-from-square tab-external" aria-hidden="true" />}
    </a>
  );

  return (
    <>
      <button className="iconbtn menu-btn" type="button" aria-controls="site-sidebar" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" aria-expanded={menuOpen}>
        <i className={menuOpen ? 'fa-solid fa-xmark' : 'fa-solid fa-bars'} aria-hidden="true" />
      </button>
      <div className="app-shell">
        <aside id="site-sidebar" className={`sidebar${menuOpen ? ' open' : ''}`}>
          <a className="brand" href={brand.href || '#home'} onClick={(e) => {
            if (!tabs[0] || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            nav(tabs[0].id);
          }}>
            <span className="logo">{brand.initials || 'go'}</span>
            <span className="txt">{brand.title} <span className="sub">{brand.sub}</span></span>
          </a>
          <nav aria-label="Sections" className={`tabs${menuOpen ? ' open' : ''}`}>
            {sections.map((t, index) => (
              <Fragment key={t.id}>
                {t.section && (index === 0 || t.section !== sections[index - 1].section) && <div className="nav-section-heading nav-group-heading">{t.section}</div>}
                {renderTab(t)}
              </Fragment>
            ))}
            {libraries.length > 0 && (
              <>
                <div className="nav-section-heading nav-lib-count">Libraries <span>{libraries.length}</span>
                  {!term && origins.length > 1 && (
                    <button type="button" className="nav-fold-all" aria-label={allClosed ? 'Expand all ecosystems' : 'Collapse all ecosystems'}
                      title={allClosed ? 'Expand all ecosystems' : 'Collapse all ecosystems'}
                      onClick={() => setCollapsed(allClosed ? [] : origins)}>
                      <i aria-hidden="true" className={'fa-solid fa-angles-' + (allClosed ? 'down' : 'up')} />
                    </button>
                  )}
                </div>
                <label className="sr-only" htmlFor="sidebar-library-search">Filter navigation libraries</label>
                <input id="sidebar-library-search" className="nav-filter" type="search"
                  placeholder="Library or ecosystem…" value={query} onChange={e => setQuery(e.target.value)} />
                {Array.from(groups, ([name, entries]) => {
                  if (!name) return <Fragment key="other">{entries.map(renderTab)}</Fragment>;
                  const expanded = !!term || !collapsed.includes(name);
                  const label = <>{renderOriginIcon?.(name)}{name}<span>{entries.length}</span></>;
                  return (
                    <div className="nav-origin" role="group" aria-label={name} key={name}>
                      {term ? <div className="nav-origin-row">{label}</div> :
                        <button type="button" className="nav-origin-row" aria-expanded={expanded}
                          onClick={() => setCollapsed(previous => expanded ? [...previous, name] : previous.filter(n => n !== name))}>
                          {label}<i className="fa-solid fa-chevron-down" aria-hidden="true" />
                        </button>}
                      {expanded && entries.map(renderTab)}
                    </div>
                  );
                })}
                {!groups.size && <p className="nav-empty">No matching libraries.</p>}
              </>
            )}
          </nav>
          <div className="nav-actions">
            <ThemeToggle />
            {github && (
              <a className="iconbtn star" href={github} target="_blank" rel="noopener noreferrer">
                <i className="fa-brands fa-github" aria-hidden="true" /><span className="label">GitHub</span>
              </a>
            )}
          </div>
        </aside>
        {menuOpen && <div className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
        <div className="app-main">
          <main className="wrap">{children}</main>
          {footer && <footer className="wrap" style={{ padding: '2rem', textAlign: 'center', color: 'var(--fg-dim)' }}>{footer}</footer>}
        </div>
      </div>
    </>
  );
}
