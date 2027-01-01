'use client';

import { useEffect, useState } from 'react';
import { withBase } from '../basePath';

type Counts = Record<'critical' | 'high' | 'medium' | 'low' | 'none', number>;
type Summary = {
  catalog: { syncedAt: string; stale: boolean } | null;
  project: { state: 'published'; open: Counts } | { state: 'private' | 'unavailable' };
};

const format = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

export function MyCveSummary() {
  const [summary, setSummary] = useState<Summary | null>();
  const [attempt, setAttempt] = useState(0);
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
  const failed = summary !== undefined && (!catalog || project?.state === 'unavailable');
  return (
    <section className="mycve" aria-label="MyCVE">
      <div className="mycve-line">
        <strong><i aria-hidden="true" className="fa-solid fa-shield-halved" /> MyCVE</strong>
        <span role="status">
          {summary === undefined ? 'Checking catalog…' : catalog ? (
            <>
              {catalog.stale ? 'Catalog delayed · Last sync ' : 'CVE catalog synced '}
              <time dateTime={catalog.syncedAt}>{format.format(new Date(catalog.syncedAt))}</time>
            </>
          ) : 'CVE catalog status unavailable'}
        </span>
        {failed && <button type="button" onClick={() => { setSummary(undefined); setAttempt(n => n + 1); }}>Retry</button>}
        <a href="https://mycve.io/app/projects" target="_blank" rel="noopener noreferrer">
          Open MyCVE projects <span aria-hidden="true">↗</span>
        </a>
      </div>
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
