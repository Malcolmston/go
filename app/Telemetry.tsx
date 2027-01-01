'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import * as Sentry from '@sentry/nextjs';
import { safeRoute } from '../src/telemetry';

const preference = 'goported-analytics-v1';
let replayInstalled = false;
let sessionId: string | undefined;
let sessionStart = 0;
function privacySignal() {
  return navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}
function targetKey(element: Element) {
  // Structural indicator only: no text, values, hrefs, or arbitrary IDs.
  const parts: string[] = [];
  let current: Element | null = element;
  for (let i = 0; current && i < 5; i++, current = current.parentElement) {
    const tag = current.tagName.toLowerCase();
    const index = current.parentElement ? Array.from(current.parentElement.children).filter(child => child.tagName === current!.tagName).indexOf(current) : 0;
    parts.unshift(tag + ':' + index);
  }
  return parts.join('/');
}
function componentName(el: Element) {
  const name = el.closest('[data-sentry-component]')?.getAttribute('data-sentry-component') || '';
  return /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(name) ? name : 'unannotated';
}
export default function Telemetry() {
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN || privacySignal()) return;
    setReady(true);
    try { setAllowed(localStorage.getItem(preference) === 'yes'); } catch { /* storage optional */ }
  }, []);
  function toggle() {
    const next = !allowed;
    try { localStorage.setItem(preference, next ? 'yes' : 'no'); } catch { /* storage optional */ }
    setAllowed(next);
    if (!next) {
      void Sentry.getReplay()?.stop();
      sessionId = undefined;
      sessionStart = 0;
      try { sessionStorage.removeItem(preference); } catch { /* storage optional */ }
    }
  }
  useEffect(() => {
    if (!allowed || privacySignal()) return;
    if (!sessionId) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(preference) || 'null') as { id: string; started: number } | null;
        if (saved && /^[a-f0-9-]{36}$/.test(saved.id) && Date.now() - saved.started < 3600000) {
          sessionId = saved.id; sessionStart = saved.started;
        }
      } catch { /* storage optional */ }
      if (!sessionId) { sessionId = crypto.randomUUID(); sessionStart = Date.now(); }
      try { sessionStorage.setItem(preference, JSON.stringify({ id: sessionId, started: sessionStart })); } catch { /* storage optional */ }
    }
    if (!replayInstalled) {
      Sentry.addIntegration(Sentry.replayIntegration({
        maskAllText: true, maskAllInputs: true, blockAllMedia: true,
        networkCaptureBodies: false,
        networkDetailAllowUrls: [],
        beforeAddRecordingEvent: () => null,
        block: ['.ace_editor', 'textarea', '[contenteditable]', 'form', '[data-private]'],
      }));
      replayInstalled = true;
    } else {
      // Resume error-only buffering rather than forcing a full replay.
      Sentry.getReplay()?.startBuffering();
    }
  }, [allowed]);
  useEffect(() => {
    if (!allowed || !sessionId || privacySignal()) return;
    const route = safeRoute(pathname);
    const id = sessionId;
    const started = Date.now();
    let activeSince = document.visibilityState === 'visible' ? started : 0;
    let activeMs = 0;
    const report = (name: string, details: Record<string, string | number> = {}) =>
      Sentry.logger.info(name, { route, session_id: id, ...details });
    const saveTime = () => {
      if (activeSince) { activeMs += Date.now() - activeSince; activeSince = 0; }
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') { if (!activeSince) activeSince = Date.now(); }
      else { saveTime(); report('goported.page_dwell', { visible_ms: activeMs }); }
    };
    const heartbeat = () => report('goported.session_heartbeat', {
      visible_ms: activeMs + (activeSince ? Date.now() - activeSince : 0),
      session_elapsed_ms: Date.now() - sessionStart,
    });
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const target = event.target.closest('button,a,[role="button"],[role="tab"],[role="menuitem"],summary,input[type="button"],input[type="submit"]');
      if (!target || target.closest('[data-private],.ace_editor')) return;
      report('goported.interaction', { control: targetKey(target), component: componentName(target), kind: target.tagName.toLowerCase() });
    };
    // Observe labeled components entering the viewport, not mouse movements or eyes.
    const visible = new Map<Element, number>();
    const componentTimes = new Map<string, number>();
    const accumulate = (element: Element, start: number) => {
      const name = componentName(element);
      if (name !== 'unannotated') componentTimes.set(name, (componentTimes.get(name) ?? 0) + Date.now() - start);
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      for (const entry of entries) {
        const since = visible.get(entry.target);
        if (entry.isIntersecting && document.visibilityState === 'visible') {
          if (since === undefined) visible.set(entry.target, Date.now());
        } else if (since !== undefined) {
          accumulate(entry.target, since); visible.delete(entry.target);
        }
      }
    }, { threshold: 0.25 });
    const observed = new Set<Element>();
    const scan = () => {
      for (const element of document.querySelectorAll('[data-sentry-component]')) {
        if (observed.size >= 200) break;
        if (!observed.has(element) && !element.closest('form,.ace_editor,[data-private]')) {
          observed.add(element); observer?.observe(element);
        }
      }
    };
    const componentVisibility = () => {
      if (document.visibilityState === 'hidden') {
        for (const [element, since] of visible) accumulate(element, since);
        visible.clear();
      } else {
        for (const element of observed) { observer?.unobserve(element); observer?.observe(element); }
      }
    };
    scan();
    const scanTimer = window.setInterval(scan, 5000);
    document.addEventListener('visibilitychange', componentVisibility);
    const flushComponents = () => {
      for (const [element, since] of visible) {
        accumulate(element, since); visible.set(element, Date.now());
      }
      for (const [component, elapsed] of componentTimes) {
        if (elapsed >= 1000) {
          report('goported.component_dwell', { component, visible_ms: elapsed });
          componentTimes.delete(component);
        }
      }
    };
    const componentTimer = window.setInterval(flushComponents, 30000);
    window.addEventListener('pagehide', flushComponents);
    report('goported.page_view');
    document.addEventListener('click', click, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', heartbeat);
    const timer = window.setInterval(heartbeat, 30000);
    return () => {
      saveTime();
      flushComponents();
      observer?.disconnect();
      window.clearInterval(scanTimer);
      window.clearInterval(componentTimer);
      window.removeEventListener('pagehide', flushComponents);
      document.removeEventListener('visibilitychange', componentVisibility);
      report('goported.page_dwell', { visible_ms: activeMs });
      document.removeEventListener('click', click, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', heartbeat);
      window.clearInterval(timer);
    };
  }, [allowed, pathname]);
  // Only hide the preference row. Keep the existing consent and tracking lifecycle.
  if (!ready || pathname === '/') return null;
  return <div className="small dim" style={{ marginTop: '.4rem' }}>
    <button type="button" className="btn" onClick={toggle} aria-pressed={allowed}>
      Optional analytics: {allowed ? 'on' : 'off'}
    </button>
    {' · Anonymous usage and masked session replay; no typed content.'}
  </div>;
}
