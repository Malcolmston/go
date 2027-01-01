import { describe, expect, it } from 'vitest';
import { commonOptions, safeRoute, scrubBreadcrumb, scrubEvent, scrubSpan, scrubMetric, serverSampleRate, serverIntegrations } from '../../src/telemetry';
describe('telemetry privacy', () => {
  it('removes search strings, fragments and unknown routes', () => {
    expect(safeRoute('/lib/react?token=private#secret')).toBe('/lib/react');
    expect(safeRoute('/api/chat?prompt=private')).toBe('/api/:route');
    expect(safeRoute('/private/secret')).toBe('/other');
  });
  it('drops raw DOM and console breadcrumbs', () => {
    expect(scrubBreadcrumb({ category: 'ui.click', message: 'secret' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'console', message: 'secret' })).toBeNull();
  });
  it('strips request data and user information', () => {
    const result = scrubEvent({ request: { method: 'POST', url: 'https://example.com/?secret=1', data: 'secret' }, user: { email: 'private@example.com' }, extra: { prompt: 'secret' }, exception: { values: [{ type: 'TypeError', value: 'secret' }] } });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result.user).toBeUndefined();
    expect(result.exception?.values?.[0].value).toBe('TypeError');
  });
  it('strips span URLs, arbitrary attributes and sensitive operation names', () => {
    const result = scrubSpan({ trace_id: 'trace', span_id: 'span', name: 'POST /api/chat?prompt=secret', start_timestamp: 1, status: 'ok', is_segment: true, attributes: {'sentry.op': 'http.server', 'url.full': 'secret', 'http.response.status_code': 200} });
    expect(result.name).toBe('/api/:route');
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});

describe('Sentry signal privacy and correlation', () => {
  it('preserves fixed agent fields and profile links while dropping model content and scope data', () => {
    const attrs = {
      'sentry.op': 'gen_ai.chat', 'gen_ai.operation.name': 'chat',
      'gen_ai.request.model': '@cf/openai/gpt-oss-20b', 'gen_ai.provider.name': 'cloudflare',
      'gen_ai.usage.input_tokens': 45, 'sentry.profiler_id': 'b'.repeat(32), 'sentry.replay_id': 'c'.repeat(32),
    };
    const result = scrubSpan({ name: 'private', links: [{ value: 'private' }], attributes: {
      ...attrs, 'gen_ai.input.messages': 'private', 'gen_ai.output.messages': 'private',
      'gen_ai.tool.name': 'private', 'gen_ai.usage.output_tokens': -2, 'sentry.profile_id': 'private',
    } });
    expect(result.name).toBe('chat @cf/openai/gpt-oss-20b');
    expect(result.attributes).toEqual(attrs);
    expect(JSON.stringify(result)).not.toContain('private');
    expect(scrubSpan({ name: 'private', attributes: { 'sentry.op': 'gen_ai.invoke_agent' } }).name).toBe('invoke_agent GoPorted Ask');
    expect(scrubSpan({ name: 'private', attributes: { 'sentry.op': 'gen_ai.execute_tool',
      'gen_ai.tool.name': 'searchSymbols' } }).name).toBe('execute_tool searchSymbols');
  });

  it('limits metrics to known signals and bounded dimensions', () => {
    const base = { name: 'goported.page_view', type: 'counter', value: 1 };
    const sample = scrubMetric({ ...base, attributes: { route: '/lib/express?secret=private', 'user.email': 'private',
      session_id: 'private', prompt: 'private', 'sentry.environment': 'test' } });
    expect(sample?.attributes).toEqual({ route: '/lib/:library', 'sentry.environment': 'test' });
    expect(scrubMetric({ ...base, name: 'private' })).toBeNull();
    expect(scrubMetric({ ...base, value: Infinity })).toBeNull();
    const api = { route: '/api/chat', method: 'POST', status: 503 };
    expect(scrubMetric({ ...base, name: 'goported.server.failure', attributes: api })?.attributes).toEqual(api);
    expect(scrubMetric({ ...base, name: 'goported.ask.turn', attributes: { outcome: 'error' } })?.attributes).toEqual({ outcome: 'error' });
  });

  it('omits only the duplicate Workers AI chat span and keeps the Ask span', () => {
    const ignored = (op: string, origin: string) => commonOptions.ignoreSpans.some(filter =>
      filter.op.test(op) && filter.attributes['sentry.origin'].test(origin));
    expect(ignored('gen_ai.chat', 'auto.ai.cloudflare.workers_ai')).toBe(true);
    expect(ignored('gen_ai.chat', 'manual')).toBe(false);
    expect(ignored('gen_ai.execute_tool', 'auto.ai.cloudflare.workers_ai')).toBe(false);
  });

  it('reserves tracing for Ask and keeps normal sampling elsewhere', () => {
    const context = { name: 'POST /api/chat', attributes: {}, inheritOrSampleWith: (rate: number) => rate };
    expect(serverSampleRate(context)).toBe(1);
    expect(serverSampleRate({ ...context, name: 'GET /ask' })).toBe(0.1);
    expect(serverIntegrations([{ name: 'VercelAI' }, { name: 'Other' }])).toEqual([{ name: 'Other' }]);
  });
});
