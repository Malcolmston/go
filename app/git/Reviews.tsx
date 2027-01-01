'use client';

import { useEffect, useRef, useState } from 'react';
import { GO_GIT } from '../../src/services';

export type ReviewView = 'issues' | 'pulls' | 'stacks';
type Summary = Record<ReviewView, number>;
const labels = { issues: 'Issues', pulls: 'Pull requests', stacks: 'Stacked merges' };

export function isReview(view?: string | null): view is ReviewView {
  return view === 'issues' || view === 'pulls' || view === 'stacks';
}

export function useReviewCounts(id: string) {
  const [counts, setCounts] = useState<Summary>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(GO_GIT + '/review/api/' + encodeURIComponent(id) + '/summary', {
      signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
    }).then(async response => {
      if (!response.ok) throw response.status;
      const result: Summary = await response.json();
      if (!controller.signal.aborted && [result.issues, result.pulls, result.stacks].every(n =>
        Number.isSafeInteger(n) && n >= 0)) setCounts(result);
    }).catch(() => { if (!controller.signal.aborted) setCounts(undefined); });
    return () => controller.abort();
  }, [id, revision]);
  return { counts, refresh: () => setRevision(current => current + 1) };
}

function reviewUrl(id: string, view: ReviewView, number: string | undefined, refName: string) {
  const path = GO_GIT + '/review/' + encodeURIComponent(id) + '/' + view;
  const url = new URL(number ? path + '/' + number : path);
  if (refName.startsWith('refs/heads/')) url.searchParams.set('ref', refName.slice('refs/heads/'.length));
  return url;
}

export function Reviews({ id, view, number, refName, navigate, refresh }: {
  id: string; view: ReviewView; number?: string; refName: string;
  navigate: (view: ReviewView, number?: string) => void; refresh: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(540);
  const [ready, setReady] = useState(false);
  const [late, setLate] = useState(false);
  // Child navigation updates our shareable hash without resetting its session or drafts.
  // Explicit repository tab changes mount a fresh frame.
  const [src] = useState(() => {
    const url = reviewUrl(id, view, number, refName);
    url.searchParams.set('embed', '1');
    return url.href;
  });
  const href = reviewUrl(id, view, number, refName).href;

  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setLate(true), 12000);
    return () => window.clearTimeout(timer);
  }, [ready]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== GO_GIT || !frame.current?.contentWindow ||
        event.source !== frame.current.contentWindow) return;
      const data = event.data;
      if (data?.type === 'goported-review-height' && Number.isFinite(data.height) && data.height > 0) {
        setHeight(Math.max(240, Math.min(8000, Math.ceil(data.height))));
        setReady(true);
      } else if (data?.type === 'goported-review-updated') {
        refresh();
      } else if (data?.type === 'goported-review-location' && isReview(data.section)) {
        if (data.number != null && (!Number.isSafeInteger(data.number) || data.number < 1 || data.section === 'stacks')) return;
        setReady(true);
        const item = data.number == null ? undefined : String(data.number);
        if (data.section !== view || item !== number) navigate(data.section, item);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [navigate, refresh, view, number]);

  return (
    <section className="git-reviews" aria-label={labels[view]}>
      {!ready && <p role="status">{late ? 'The Git server is taking longer than expected. ' : 'Loading ' + labels[view].toLowerCase() + '… '}
        {late && <a href={href} target="_blank" rel="noopener noreferrer">Open directly ↗</a>}</p>}
      <iframe ref={frame} title={labels[view] + ' for ' + id} src={src} height={height}
        referrerPolicy="no-referrer" sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
      <a className="git-review-direct" href={href} target="_blank" rel="noopener noreferrer">Open on Git server ↗</a>
    </section>
  );
}
