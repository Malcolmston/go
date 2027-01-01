'use client';

import { useEffect, useState } from 'react';
import { getReleases, safeHttpUrl } from '../versions';
import type { Release } from '../versions';
import type { RelLib } from './ReleaseList';

// Render notes as text and narrow URL links, never as interpolated HTML.
function releaseNotes(text: string) {
  return text.split(/(https?:\/\/[^\s<>"')]+)/g).map((part, index) => {
    const href = index % 2 === 1 ? safeHttpUrl(part) : '';
    return href
      ? <a key={index} href={href} target="_blank" rel="noopener noreferrer">{part}</a>
      : part;
  });
}

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

interface State {
  loading: boolean;
  rels: Release[];
  err: boolean;
}

export interface LibReleasesProps {
  lib: RelLib;
  lazy?: boolean;
}

// LibReleases renders the live release history + notes for a single library,
// read via the shared API route with a direct GitHub fallback.
export function LibReleases({ lib, lazy = false }: LibReleasesProps) {
  const [requested, setRequested] = useState(!lazy);
  const [state, setState] = useState<State>({ loading: !lazy, rels: [], err: false });
  useEffect(() => {
    if (!requested) return;
    let alive = true;
    setState({ loading: true, rels: [], err: false });
    getReleases(lib.repo, lazy)
      .then((rels) => alive && setState({ loading: false, rels, err: false }))
      .catch(() => alive && setState({ loading: false, rels: [], err: true }));
    return () => { alive = false; };
  }, [lib.repo, requested, lazy]);

  return (
    <div className="rel-lib">
      <div className="rel-head">
        <span className="ico" style={{ color: lib.accent }} dangerouslySetInnerHTML={{ __html: lib.icon }} />
        <h3>{lib.name}</h3>
        <a className="cl pill b" href={`${lib.url}/blob/main/CHANGELOG.md`} target="_blank" rel="noopener noreferrer">
          <i className="fa-solid fa-file-lines" />&nbsp;Changelog
        </a>
      </div>
      <div className="rel-items">
        {!requested && <button className="btn release-load" type="button" aria-label={`Load release history for ${lib.name}`} onClick={() => { setState({ loading: true, rels: [], err: false }); setRequested(true); }}>Load release history</button>}
        {requested && state.loading && <div className="rel-empty">Loading releases…</div>}
        {requested && !state.loading && state.err && (
          <div className="rel-empty">Couldn't load releases right now — see the{' '}
            <a href={`${lib.url}/releases`} target="_blank" rel="noopener noreferrer">releases page</a>.</div>
        )}
        {requested && !state.loading && !state.err && state.rels.length === 0 && (
          <div className="rel-empty">No releases yet.</div>
        )}
        {requested && !state.loading && !state.err && state.rels.map((rel, i) => {
          const notes = (rel.body || '').trim();
          return (
            <details className="rel-item" key={rel.id} open={i === 0}>
              <summary>
                <span className="tagn">{rel.tag_name}</span>
                {i === 0 && <span className="latest">latest</span>}
                <span className="when">{fmtDate(rel.published_at)}</span>
                <a className="when" href={rel.html_url || `${lib.url}/releases`} target="_blank" rel="noopener noreferrer" title="Open on GitHub" style={{ marginLeft: '.2rem' }}>
                  <i className="fa-solid fa-arrow-up-right-from-square" />
                </a>
                <span className="chev">▸</span>
              </summary>
              {notes
                ? <div className="rel-notes">{releaseNotes(notes)}</div>
                : <div className="rel-empty">No release notes.</div>}
            </details>
          );
        })}
      </div>
    </div>
  );
}
