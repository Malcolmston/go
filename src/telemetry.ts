import type { Event, Breadcrumb } from '@sentry/nextjs';

export const analyticsEvents = new Set(['goported.page_view', 'goported.page_dwell', 'goported.interaction', 'goported.session_heartbeat', 'goported.component_dwell']);
export function safeRoute(path: string): string {
  const clean = path.split(/[?#]/, 1)[0];
  if (/^\/(lib|parity)\/[a-z0-9][a-z0-9.-]{0,70}$/i.test(clean)) return clean;
  if (/^\/(|pipeline|releases|ask|security|faq|parity|about|explore|ai|howto|privacy)$/.test(clean)) return clean;
  if (clean.startsWith('/api/')) return '/api/:route';
  return '/other';
}
export function scrubBreadcrumb(b: Breadcrumb): Breadcrumb | null {
  // Never send user text, DOM selectors, request bodies, or arbitrary console output.
  if (b.category === 'navigation') return { category: 'navigation', data: { to: safeRoute(String(b.data?.to ?? '')) }, timestamp: b.timestamp };
  return null;
}
export function scrubEvent<T extends Event>(event: T): T {
  delete event.user;
  delete event.extra;
  delete event.logentry;
  delete event.message;
  if (event.request) {
    event.request = { method: event.request.method };
  }
  if (event.exception?.values) for (const ex of event.exception.values) {
    ex.value = ex.type || 'Error';
    for (const frame of ex.stacktrace?.frames ?? []) {
      delete frame.vars;
      delete frame.pre_context;
      delete frame.post_context;
      delete frame.context_line;
    }
  }
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb).filter((b): b is Breadcrumb => b !== null);
  if (event.transaction) event.transaction = safeRoute(event.transaction.replace(/^[A-Z]+ /, ''));
  return event;
}
const spanKeys = new Set(['sentry.op', 'sentry.origin', 'http.request.method', 'http.response.status_code', 'http.status_code', 'http.method', 'sentry.source', 'sentry.sample_rate', 'browser.name', 'browser.version', 'os.name', 'next.span_type']);
export function scrubSpan<T extends { name: string; attributes: Record<string, unknown> }>(span: T): T {
  const name = span.name.replace(/^[A-Z]+ /, '');
  const op = span.attributes['sentry.op'];
  const safeName = name.startsWith('/') ? safeRoute(name) : typeof op === 'string' && /^[a-z.0-9_-]{1,60}$/.test(op) ? op : 'operation';
  return { ...span, name: safeName, attributes: Object.fromEntries(Object.entries(span.attributes).filter(([key, value]) => spanKeys.has(key) || (typeof value === 'number' && /^(measurements\.|web_vital\.)/.test(key)))) };
}
export const commonOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_DEPLOY_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  sendDefaultPii: false,
  enableLogs: true,
  tracesSampleRate: 0.1,
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSend: scrubEvent,
  beforeSendSpan: scrubSpan,
};
