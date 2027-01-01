import * as Sentry from '@sentry/nextjs';

// API logs describe the outcome only, never request headers, URL queries, code,
// chat prompts, user content, or returned data.
export function observeRoute<Args extends unknown[]>(route: string, method: string, handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    const started = Date.now();
    try {
      const response = await handler(...args);
      if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
        const attributes = { route, method, status: response.status, duration_ms: Date.now() - started };
        if (response.status >= 500) Sentry.logger.error('goported.server.request', attributes);
        else if (response.status >= 400) Sentry.logger.warn('goported.server.request', attributes);
        else Sentry.logger.info('goported.server.request', attributes);
      }
      return response;
    } catch (error) {
      if (process.env.NEXT_PUBLIC_SENTRY_DSN) Sentry.logger.error('goported.server.request_failed', { route, method, duration_ms: Date.now() - started });
      throw error;
    }
  };
}
