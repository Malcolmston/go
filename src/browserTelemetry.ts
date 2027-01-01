import type { Event } from '@sentry/nextjs';
import { safeRoute } from './telemetry';

export const sessionKey = 'goported-analytics-v1';

export function privacySignal() {
  return typeof navigator === 'undefined' || navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

// Replay snapshots can include the full current URL even with text masking on.
// Limit them to opted-in sessions on known pages without queries or fragments.
function safePage(value: string) {
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin && !url.search && !url.hash &&
      safeRoute(url.pathname) === url.pathname && url.pathname !== '/other';
  } catch { return false; }
}

export function replayAllowed() {
  try {
    return !privacySignal() && localStorage.getItem(sessionKey) === 'yes' && safePage(location.href);
  } catch { return false; }
}

export function scrubReplay(event: Event & { urls?: string[]; segment_names?: string[] }) {
  if (event.type !== 'replay_event') return event;
  // Replay events use their own transport, outside the usual beforeSend hook.
  if (!replayAllowed() || !event.urls?.every(safePage)) return null;
  delete event.request;
  delete event.extra;
  delete event.user;
  delete event.breadcrumbs;
  event.segment_names = [];
  return event;
}
