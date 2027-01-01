'use client';

import { useEffect, useId, useState } from 'react';
import { withBase } from '../basePath';

type Counts = Record<'critical' | 'high' | 'medium' | 'low' | 'none', number>;
export type MyCveFeed = {
  source: 'live' | 'snapshot';
  fetchedAt: string;
  issues: {
    id: string;
    title: string;
    severity: 'critical' | 'high' | 'medium' | 'low' | 'unknown';
    score: number | null;
    publishedAt: string | null;
  }[];
};
type Summary = {
  catalog: { syncedAt: string; stale: boolean } | null;
  project: { state: 'published'; open: Counts } | { state: 'private' | 'unavailable' };
  feed: MyCveFeed | null;
};

const previewSize = 3;
const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const syncFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short',
});

function FeedDate({ feed, catalog }: { feed: MyCveFeed; catalog?: Summary['catalog'] }) {
  const snapshot = feed.source === 'snapshot';
  const date = snapshot || !catalog ? feed.fetchedAt : catalog.syncedAt;
  const label = snapshot ? 'Snapshot from' : !catalog ? 'Fetched' : catalog.stale ? 'Catalog delayed · Last sync' : 'CVE catalog synced';
  return <>{label} <time dateTime={date}>{syncFormat.format(new Date(date))}</time></>;
}

export function MyCveSummary({ initialFeed }: { initialFeed?: MyCveFeed | null }) {
  const [summary, setSummary] = useState<Summary | null>();
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const listId = useId();

  useEffect(() => {
    const request = new AbortController();
    fetch(withBase('api/security/mycve'), { signal: request.signal })
      .then(async response => {
        if (!response.ok) return null;
        const data = await response.json();
        return data?.project?.state ? data as Summary : null;
      })
      .then(data => { if (!request.signal.aborted) setSummary(data); })
      .catch(() => { if (!request.signal.aborted) setSummary(null); });
    return () => request.abort();
  }, [attempt]);

  const { catalog, project } = summary ?? {};
  const feed = summary?.feed ?? initialFeed;
  const issues = feed?.issues.slice(0, 12) ?? [];
  const term = query.trim().toLowerCase();
  const visible = issues.filter(issue => !term || [issue.id, issue.title, issue.severity].join(' ').toLowerCase().includes(term));
  const failed = summary !== undefined && (!summary?.feed || project?.state === 'unavailable');
  return (
    <section className="mycve" aria-label="MyCVE advisories">
      <div className="mycve-line">
        <h2><i aria-hidden="true" className="fa-solid fa-shield-halved" /> MyCVE advisories</h2>
        <span role="status">
          {feed ? <FeedDate feed={feed} catalog={catalog} /> :
            summary === undefined ? 'Loading advisories…' : 'Advisories temporarily unavailable'}
        </span>
        {failed && <button type="button" onClick={() => { setSummary(undefined); setAttempt(n => n + 1); }}>Retry</button>}
      </div>
      {feed && <>
        <p>MyCVE covers software across all ecosystems. These advisories have no confirmed link to GoPorted. Select Go ports for library-specific findings.</p>
        {issues.length ? (<>
          <label className="sec-query">Search this update
            <input type="search" placeholder="CVE ID, title or severity" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          {!visible.length && <p>No advisories match this search. <button type="button" onClick={() => setQuery('')}>Clear search</button></p>}
          <ul className="mycve-issues" id={listId}>
            {visible.slice(0, expanded || term ? visible.length : previewSize).map(issue => (
              <li key={issue.id}>
                <span className="mycve-ref">
                  <code>{issue.id}</code>
                  {issue.publishedAt && <time dateTime={issue.publishedAt}>{dateFormat.format(new Date(issue.publishedAt))}</time>}
                </span>
                <span className="mycve-title">{issue.title}</span>
                <span className="sec-severity" data-severity={issue.severity}>
                  {issue.severity === 'unknown' ? 'Unrated' : issue.severity}
                  {issue.score !== null && <b> {issue.score.toFixed(1)}</b>}
                </span>
              </li>
            ))}
          </ul>
        </>) : <p>No published advisories in this update.</p>}
        {!term && issues.length > previewSize && (
          <button className="mycve-toggle" type="button" aria-controls={listId} aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>
            {expanded ? 'Show fewer advisories' : 'Show all ' + issues.length + ' advisories'}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </>}
      {project?.state === 'published' && (
        <div className="mycve-counts">
          <strong>Open project findings</strong>
          {(['critical', 'high', 'medium', 'low', 'none'] as const).map(level => (
            <span key={level}><b>{project.open[level].toLocaleString('en-US')}</b> {level === 'none' ? 'no severity' : level}</span>
          ))}
        </div>
      )}
      {project?.state === 'unavailable' && <p>Project totals are temporarily unavailable.</p>}
    </section>
  );
}
