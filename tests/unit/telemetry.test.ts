import { describe, expect, it } from 'vitest';
import { safeRoute, scrubBreadcrumb, scrubEvent, scrubSpan } from '../../src/telemetry';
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
