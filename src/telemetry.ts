import type { Event, Breadcrumb } from '@sentry/nextjs';

export const analyticsEvents = new Set(['goported.page_view', 'goported.page_dwell', 'goported.interaction', 'goported.session_heartbeat', 'goported.component_dwell']);
export function safeRoute(path: string): string {
  const clean = path.split(/[?#]/, 1)[0];
  if (/^\/(lib|parity)\/[a-z0-9][a-z0-9.-]{0,70}$/i.test(clean)) return clean;
  if (/^\/(|pipeline|releases|ask|security|faq|parity|about|explore|ai|howto|privacy|developers|repository|git)$/.test(clean)) return clean;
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
  if (event.contexts?.trace) {
    const trace = event.contexts.trace;
    delete trace.data;
    delete trace.description;
  }
  if (event.contexts?.response) delete event.contexts.response.headers;
  if (event.exception?.values) for (const ex of event.exception.values) {
    ex.value = ex.type || 'Error';
    if (ex.mechanism) delete ex.mechanism.data;
    for (const frame of ex.stacktrace?.frames ?? []) {
      delete frame.vars;
      delete frame.pre_context;
      delete frame.post_context;
      delete frame.context_line;
    }
  }
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb).filter((b): b is Breadcrumb => b !== null);
  if (event.transaction) event.transaction = spanRoute(event.transaction.replace(/^[A-Z]+ /, ''));
  return event;
}

// The SDK adds attributes from the current scope before the application hooks
// run. Keep correlation IDs on traces and out of metric dimensions.
const sdkFields = new Set(['sentry.environment', 'sentry.release', 'sentry.sdk.name', 'sentry.sdk.version']);
const spanKeys = new Set([
  'sentry.op', 'sentry.origin', 'sentry.source', 'sentry.sample_rate', 'sentry.trace_lifecycle',
  'sentry.kind', 'sentry.segment.name.source', 'thread.id', 'http.request.method',
  'http.response.status_code', 'http.status_code', 'http.method', 'browser.name',
  'browser.version', 'os.name', 'next.span_type',
]);
const aiValues = new Map<string, readonly string[]>([
  ['gen_ai.operation.name', ['invoke_agent', 'chat', 'execute_tool']],
  ['gen_ai.agent.name', ['GoPorted Ask']],
  ['gen_ai.provider.name', ['cloudflare', 'vercel.ai_gateway']],
  ['gen_ai.request.model', ['@cf/openai/gpt-oss-20b', 'gateway']],
  ['gen_ai.response.model', ['@cf/openai/gpt-oss-20b', 'gateway']],
  ['gen_ai.tool.name', ['findLibraries', 'getConnections', 'searchSymbols', 'getExample', 'getSecurityNotes', 'runCode', 'unknown']],
]);
const apiPath = /^\/api\/(?:chat|search|repository|git|health|graphql|versions|playground|module-discovery|security\/mycve|parity(?:\/live\/(?:node[0-4]|catalog|sandbox))?)$/;
function spanRoute(value: string) {
  const clean = value.split(/[?#]/, 1)[0];
  // Only retain the fixed API labels we supplied. Collapse raw request URLs.
  return clean === value && apiPath.test(clean) ? clean : safeRoute(clean);
}

function keepSpanField(key: string, value: unknown) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return false;
    if (/^gen_ai\.usage\.(input|output|total)_tokens$/.test(key)) return Number.isSafeInteger(value) && value >= 0;
    return spanKeys.has(key) || /^(measurements\.|web_vital\.)/.test(key);
  }
  if (typeof value !== 'string' || value.length > 160) return false;
  if (aiValues.has(key)) return aiValues.get(key)?.includes(value);
  if (/^sentry\.(profiler_id|profile_id|replay_id)$/.test(key)) return /^[0-9a-f]{32}$/i.test(value);
  if (key === 'sentry.segment.id') return /^[0-9a-f]{16}$/i.test(value);
  if (key === 'thread.name') return value === 'main' || value === 'MainThread';
  return sdkFields.has(key) || spanKeys.has(key);
}

export function scrubSpan<T extends { name: string; attributes: Record<string, unknown>; links?: unknown[] }>(span: T): T {
  const name = typeof span.name === 'string' ? span.name.replace(/^[A-Z]+ /, '') : '';
  const attributes = Object.fromEntries(Object.entries(span.attributes ?? {}).filter(([key, value]) => keepSpanField(key, value)));
  const op = attributes['sentry.op'];
  let safeName = name.startsWith('/') ? spanRoute(name)
    : typeof op === 'string' && /^[a-z.0-9_-]{1,60}$/.test(op) ? op : 'operation';
  // Derive AI span names only from bounded metadata, never from prompt text.
  if (op === 'gen_ai.invoke_agent') safeName = 'invoke_agent GoPorted Ask';
  if (op === 'gen_ai.chat') safeName = 'chat ' + (attributes['gen_ai.request.model'] ?? 'gateway');
  if (op === 'gen_ai.execute_tool') safeName = 'execute_tool ' + (attributes['gen_ai.tool.name'] ?? 'unknown');
  const result = { ...span, name: safeName, attributes };
  delete result.links;
  return result;
}

const metricNames = new Set([
  'goported.page_view', 'goported.page_dwell', 'goported.component_dwell', 'goported.interaction',
  'goported.server.request', 'goported.server.duration', 'goported.server.failure',
  'goported.ask.turn', 'goported.ask.duration',
]);

export function scrubMetric<T extends { name: string; value: number; attributes?: Record<string, unknown> }>(metric: T): T | null {
  if (!metricNames.has(metric.name) || !Number.isFinite(metric.value)) return null;
  const attributes: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(metric.attributes ?? {})) {
    if (key === 'status' && typeof value === 'number' && Number.isInteger(value) && value >= 100 && value < 600) {
      attributes.status = value;
    }
    if (typeof value !== 'string' || value.length > 128) continue;
    if (sdkFields.has(key)) attributes[key] = value;
    if (key === 'method' && /^(GET|POST)$/.test(value)) attributes.method = value;
    if (key === 'outcome' && /^(ok|error|cancelled)$/.test(value)) attributes.outcome = value;
    if (key === 'route') {
      attributes.route = /^\/(lib|parity)\//.test(value) ? '/' + value.split('/')[1] + '/:library' : spanRoute(value);
    }
    if ((key === 'component' || key === 'kind') && /^[a-z][a-z0-9_-]{0,80}$/i.test(value)) attributes[key] = value;
  }
  return { ...metric, attributes };
}

// AI SDK calls are instrumented explicitly so SDK defaults never capture
// message or tool payloads or count the same call twice.
export function serverIntegrations<T extends { name: string }>(defaults: T[]) {
  return defaults.filter(integration => integration.name !== 'VercelAI');
}

// A single Ask request produces one trace with child model and tool spans.
// Keep the normal distributed-tracing decision for other requests.
export function serverSampleRate(context: {
  name: string; attributes: Record<string, unknown>; inheritOrSampleWith: (rate: number) => number;
}) {
  const path = context.attributes['url.path'] ?? context.attributes['http.route'];
  if (path === '/api/chat' || /^(?:POST )?\/api\/chat$/.test(context.name)) return 1;
  return context.inheritOrSampleWith(0.1);
}

export const commonOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_DEPLOY_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  sendDefaultPii: false,
  enableLogs: true,
  tracesSampleRate: 0.1,
  // Cloudflare instruments AI.run independently of the VercelAI integration.
  // Keep the Ask model span, which follows the entire stream and reports usage.
  ignoreSpans: [{
    op: /^gen_ai\.chat$/,
    attributes: { 'sentry.origin': /^auto\.ai\.cloudflare\.workers_ai$/ },
  }],
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSend: scrubEvent,
  beforeSendSpan: scrubSpan,
  beforeSendMetric: scrubMetric,
};
