'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import * as Sentry from '@sentry/nextjs';
import { safeRoute } from '../src/telemetry';
import { privacySignal, replayAllowed, scrubReplay, sessionKey } from '../src/browserTelemetry';

let replayInstalled = false;
let sessionId: string | undefined;
let sessionStart = 0;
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
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN || privacySignal()) return;
    if (!sessionId) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(sessionKey) || 'null') as { id: string; started: number } | null;
        if (saved && /^[a-f0-9-]{36}$/.test(saved.id) && Date.now() - saved.started < 3600000) {
          sessionId = saved.id; sessionStart = saved.started;
        }
      } catch { /* storage optional */ }
      if (!sessionId) {
        if (!globalThis.crypto?.randomUUID) return;
        sessionId = crypto.randomUUID();
        sessionStart = Date.now();
      }
      try { sessionStorage.setItem(sessionKey, JSON.stringify({ id: sessionId, started: sessionStart })); } catch { /* storage optional */ }
    }
    // Enabling anonymous usage metrics does not enroll new visitors in replay.
    if (!replayInstalled && replayAllowed()) {
      Sentry.addEventProcessor(scrubReplay);
      Sentry.addIntegration(Sentry.replayIntegration({
        maskAllText: true, maskAllInputs: true, blockAllMedia: true,
        networkCaptureBodies: false,
        networkDetailAllowUrls: [],
        // This hook only sees custom events such as network and console entries.
        // The SDK independently records the masked DOM and interaction timeline.
        beforeAddRecordingEvent: () => null,
        maskAttributes: ['title', 'placeholder', 'aria-label', 'aria-valuetext', 'alt', 'value', 'href'],
        block: ['.ace_editor', '.gp-editor', '.gp-output', '.ask-msg', '.ask-compose',
          'pre', 'code', 'textarea', '[contenteditable]', 'form', '[data-private]'],
      }));
      replayInstalled = true;
    }
  }, []);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN || !sessionId || privacySignal()) return;
    const route = safeRoute(pathname);
    // Use route templates in metric dimensions. Keep session and control IDs in logs only.
    const metricRoute = route.replace(/^\/(lib|parity)\/[^/]+$/, '/$1/:library');
    const id = sessionId;
    const started = Date.now();
    let activeSince = document.visibilityState === 'visible' ? started : 0;
    let activeMs = 0;
    const report = (name: string, details: Record<string, string | number> = {}) =>
      Sentry.logger.info(name, { route, session_id: id, ...details });
    const saveTime = () => {
      if (activeSince) { activeMs += Date.now() - activeSince; activeSince = 0; }
    };
    let reportedMs = 0;
    const reportDwell = () => {
      saveTime();
      report('goported.page_dwell', { visible_ms: activeMs });
      // Dwell logs are cumulative. Metrics count each visible interval only once.
      if (activeMs > reportedMs) {
        Sentry.metrics.distribution('goported.page_dwell', activeMs - reportedMs, {
          unit: 'millisecond', attributes: { route: metricRoute },
        });
        reportedMs = activeMs;
      }
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') { if (!activeSince) activeSince = Date.now(); }
      else reportDwell();
    };
    const heartbeat = () => report('goported.session_heartbeat', {
      visible_ms: activeMs + (activeSince ? Date.now() - activeSince : 0),
      session_elapsed_ms: Date.now() - sessionStart,
    });
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const target = event.target.closest('button,a,[role="button"],[role="tab"],[role="menuitem"],[role="option"],summary,input[type="button"],input[type="submit"]');
      if (!target || target.closest('[data-private],.ace_editor')) return;
      const tag = target.tagName.toLowerCase();
      const kind = ['button', 'a', 'summary', 'input'].includes(tag) ? tag : 'other';
      const component = componentName(target);
      report('goported.interaction', { control: targetKey(target), component, kind });
      Sentry.metrics.count('goported.interaction', 1, { attributes: { route: metricRoute, component, kind } });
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
          Sentry.metrics.distribution('goported.component_dwell', elapsed, {
            unit: 'millisecond', attributes: { route: metricRoute, component },
          });
          componentTimes.delete(component);
        }
      }
    };
    const componentTimer = window.setInterval(flushComponents, 30000);
    window.addEventListener('pagehide', flushComponents);
    report('goported.page_view');
    Sentry.metrics.count('goported.page_view', 1, { attributes: { route: metricRoute } });
    document.addEventListener('click', click, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', heartbeat);
    const timer = window.setInterval(heartbeat, 30000);
    return () => {
      reportDwell();
      flushComponents();
      observer?.disconnect();
      window.clearInterval(scanTimer);
      window.clearInterval(componentTimer);
      window.removeEventListener('pagehide', flushComponents);
      document.removeEventListener('visibilitychange', componentVisibility);
      document.removeEventListener('click', click, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', heartbeat);
      window.clearInterval(timer);
    };
  }, [pathname]);
  return null;
}
