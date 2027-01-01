'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { LibraryMark } from '../src/components/LibraryMark';
import { ecosystemOf, groupByOrigin } from '../src/libraryOrigins';
import { LIBS } from '../src/data';
import { search, type SearchHit } from '../src/api/graph';
import { labelForTab, pathForTab } from './nav';

export default function SiteTopbar({ active, pathname }: { active: string; pathname: string | null }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const previousPath = useRef(pathname);
  const normalized = query.trim().toLowerCase();
  const libraries = normalized ? LIBS.filter(lib => [lib.name,lib.id,lib.pkg,ecosystemOf(lib),...lib.tags].join(' ').toLowerCase().includes(normalized)).slice(0, 6) : [];
  const current = labelForTab(active);
  const isLibrary = pathname?.startsWith('/lib/');

  useLayoutEffect(() => {
    const button = trigger.current;
    function keyboard(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(value => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', keyboard);
    button?.setAttribute('aria-keyshortcuts', 'Meta+k Control+k');
    return () => {
      window.removeEventListener('keydown', keyboard);
      button?.removeAttribute('aria-keyshortcuts');
    };
  }, []);
  useEffect(() => {
    // Hydration can supply the initial pathname after the first search click.
    if (!pathname) return;
    if (previousPath.current && previousPath.current !== pathname) setOpen(false);
    previousPath.current = pathname;
  }, [pathname]);
  useEffect(() => {
    if (open) { wasOpen.current = true; input.current?.focus(); }
    else if (wasOpen.current) { wasOpen.current = false; trigger.current?.focus(); }
  }, [open]);
  useEffect(() => {
    setHits([]);
    setFailed(false);
    setLoading(open && normalized.length >= 2);
    if (!open || normalized.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const result = await search(query.trim(), 8);
        if (live) setHits(result.hits);
      } catch {
        if (live) setFailed(true);
      } finally {
        if (live) setLoading(false);
      }
    }, 220);
    return () => { live = false; clearTimeout(timer); };
  }, [open, normalized, query]);
  function trap(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const nodes = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),a[href]');
    if (!nodes?.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const close = () => { setOpen(false); setQuery(''); };
  return (
    <>
      <header className="portal-topbar">
        <nav className="portal-crumb" aria-label="Breadcrumb">
          <Link href="/" aria-label="Go collection home"><i className="fa-solid fa-house" aria-hidden="true" /><span>Collection</span></Link>
          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
          {isLibrary && <><span className="crumb-section">Libraries</span><i className="fa-solid fa-chevron-right" aria-hidden="true" /></>}
          <span aria-current="page">{current}</span>
        </nav>
        <button className="portal-search-trigger" ref={trigger} type="button" onClick={() => setOpen(true)} aria-label="Search documentation" aria-haspopup="dialog" aria-expanded={open}>
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /><span>Search documentation</span><kbd>⌘ K</kbd>
        </button>
      </header>
      {open && <div className="portal-modal-backdrop" onClick={close}>
        <div className="portal-search-dialog" role="dialog" aria-modal="true" aria-label="Search the collection" ref={dialog} onKeyDown={trap} onClick={e => e.stopPropagation()}>
          <div className="portal-dialog-input">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input ref={input} type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search libraries or API symbols…" aria-label="Search the collection" maxLength={256} />
            <button className="portal-close" type="button" onClick={close} aria-label="Close search"><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
          </div>
          <div className="portal-dialog-results" aria-busy={loading}>
            {!normalized && <><p className="portal-result-label">Quick access</p>{[
              ['explore','Explore packages','fa-solid fa-compass'], ['ask','Documentation search','fa-solid fa-magnifying-glass'], ['howto','Getting started','fa-solid fa-book-open']
            ].map(([id,label, icon]) => <Link className="portal-result" key={id} href={pathForTab(id)} onClick={close}><i className={icon} aria-hidden="true" /><span>{label}</span><i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>)}</>}
            {(!normalized || /git|repo|registr|proxy|developer|mcp|rest api/.test(normalized)) && <>
              <p className="portal-result-label">Platform</p>
              {[
                ['git', 'fa-code-branch'], ['repository', 'fa-box-open'], ['developers', 'fa-code']
              ].map(([id, icon]) => <Link className="portal-result" key={id} href={pathForTab(id)} onClick={close}>
                <i className={'fa-solid ' + icon} aria-hidden="true" />
                <span>{labelForTab(id)}</span><i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </Link>)}
            </>}
            {libraries.length > 0 && <><p className="portal-result-label">Libraries</p>{groupByOrigin(libraries, ecosystemOf).flatMap(([, group]) => group).map(lib => <Link key={lib.id} className="portal-result" href={pathForTab(lib.id)} onClick={close}><LibraryMark id={lib.id} origin={ecosystemOf(lib)} /><span><strong>{lib.name}</strong><small>{lib.pkg}</small></span><i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>)}</>}
            {normalized.length >= 2 && <><p className="portal-result-label">API symbols</p>
              {loading && <p className="portal-result-note" role="status">Searching indexed documentation…</p>}
              {failed && <p className="portal-result-note" role="status">Symbol search is unavailable. Library matches are still available.</p>}
              {!loading && !failed && !hits.length && <p className="portal-result-note">No matching symbols.</p>}
              {hits.map(hit => <Link className="portal-result" href={pathForTab(hit.library) + '#doc/' + encodeURIComponent(hit.packageImportPath) + '/' + encodeURIComponent(hit.anchor || '')} key={hit.id} onClick={close}><i className="fa-solid fa-code" aria-hidden="true" /><span><strong>{hit.name}</strong><small>{hit.packageImportPath}</small></span><span className="result-kind">{hit.kind}</span></Link>)}
            </>}
          </div>
          <div className="portal-dialog-footer">Esc to close <span>Search GoPorted libraries and API symbols</span></div>
        </div>
      </div>}
    </>
  );
}
