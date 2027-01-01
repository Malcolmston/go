import * as Sentry from '@sentry/nextjs';

// Use the route constant, never the request URL. The response stream belongs to
// the caller. Ask separately measures the complete streaming turn.
function record(route: string, method: string, status: number, started: number, thrown = false) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    const attributes = { route, method, status };
    const duration = Math.max(0, Date.now() - started);
    Sentry.metrics.count('goported.server.request', 1, { attributes });
    Sentry.metrics.distribution('goported.server.duration', duration, { attributes, unit: 'millisecond' });
    const fields = { ...attributes, duration_ms: duration };
    if (status >= 500) {
      Sentry.metrics.count('goported.server.failure', 1, { attributes });
      Sentry.logger.error(thrown ? 'goported.server.request_failed' : 'goported.server.request', fields);
      // Next captures thrown exceptions with the original stack. A handled
      // 5xx would otherwise only appear in Logs. Never read the response body.
      if (!thrown) {
        Sentry.captureException(Object.assign(new Error('API request failed'), { name: 'GoPortedApiError' }), {
          tags: { route, method, status },
          fingerprint: ['goported.api', route, method, String(status)],
        });
      }
    } else if (status >= 400) Sentry.logger.warn('goported.server.request', fields);
    else Sentry.logger.info('goported.server.request', fields);
  } catch {
    // Monitoring failures must never change a response or hide its original error.
  }
}

export function observeRoute<Args extends unknown[]>(route: string, method: string, handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    const started = Date.now();
    try {
      const response = await handler(...args);
      record(route, method, response.status, started);
      return response;
    } catch (error) {
      record(route, method, 500, started, true);
      throw error;
    }
  };
}
