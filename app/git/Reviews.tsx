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

export function Reviews({ id, view, number, refName, navigate, refresh, inspect }: {
  id: string; view: ReviewView; number?: string; refName: string;
  navigate: (view: ReviewView, number?: string) => void; refresh: () => void; inspect: (sha: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(540);
  const [ready, setReady] = useState(false);
  const [late, setLate] = useState(false);
  const url = reviewUrl(id, view, number, refName);
  const [attempt, setAttempt] = useState(0);
  url.searchParams.set('embed', '1');
  const embed = url.href;
  const [src, setSrc] = useState(embed);
  const reported = useRef('');
  const requested = useRef('');

  // Keep the account in the Git frame while changing tabs or navigating history.
  // Before its first location message, a slow or unavailable frame can still be replaced.
  useEffect(() => {
    const target = frame.current?.contentWindow;
    if (!target || !reported.current) {
      setSrc(embed);
      return;
    }
    const route = view + '/' + (number || '');
    if ((requested.current || reported.current) === route) return;
    requested.current = route;
    target.postMessage({
      type: 'goported-review-open', section: view, ...(number && { number: Number(number) }),
    }, GO_GIT);
  }, [embed, view, number]);

  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setLate(true), 12000);
    return () => window.clearTimeout(timer);
  }, [ready, attempt]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== GO_GIT || !frame.current?.contentWindow ||
        event.source !== frame.current.contentWindow) return;
      const data = event.data;
      if (data?.type === 'goported-review-height' && Number.isFinite(data.height) && data.height > 0) {
        setHeight(Math.max(240, Math.min(8000, Math.ceil(data.height))));
        setReady(true);
      } else if (data?.type === 'goported-review-commit') {
        if (typeof data.sha === 'string' && /^[a-f0-9]{40}$/.test(data.sha)) inspect(data.sha);
      } else if (data?.type === 'goported-review-updated') {
        refresh();
      } else if (data?.type === 'goported-review-location' && isReview(data.section)) {
        if (data.number != null && (!Number.isSafeInteger(data.number) || data.number < 1 || data.number > 999999999 || data.section === 'stacks')) return;
        const item = data.number == null ? undefined : String(data.number);
        const route = data.section + '/' + (item || '');
        if (requested.current && requested.current !== route) return;
        requested.current = '';
        reported.current = route;
        setReady(true);
        if (data.section !== view || item !== number) navigate(data.section, item);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [navigate, refresh, inspect, view, number]);

  return (
    <section className="git-reviews" aria-label={labels[view]}>
      {!ready && <p role="status">{late ? 'The Git server is taking longer than expected. ' : 'Loading ' + labels[view].toLowerCase() + '… '}
        {late && <button type="button" onClick={() => {
          reported.current = '';
          requested.current = '';
          setLate(false);
          setSrc(embed);
          setAttempt(current => current + 1);
        }}>Retry</button>}</p>}
      <iframe key={attempt} ref={frame} title={labels[view] + ' for ' + id} src={src} height={height}
        referrerPolicy="no-referrer" sandbox="allow-scripts allow-forms allow-same-origin" />
    </section>
  );
}
