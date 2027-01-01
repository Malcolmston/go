// Copied into .open-next after the build so Wrangler retains the generated
// module paths. The Cloudflare-aware Next SDK owns the request context.
import * as Sentry from '@sentry/nextjs/cloudflare';
import handler from './worker.js';
import { commonOptions, scrubEvent, serverIntegrations, serverSampleRate } from '../src/telemetry.ts';
export * from './worker.js';
export default Sentry.withSentry(env => ({
  ...commonOptions,
  integrations: serverIntegrations,
  tracesSampler: serverSampleRate,
  dsn: env.NEXT_PUBLIC_SENTRY_DSN || commonOptions.dsn,
  enabled: Boolean(env.NEXT_PUBLIC_SENTRY_DSN || commonOptions.dsn),
  environment: env.NEXT_PUBLIC_DEPLOY_ENV || 'cloudflare-production',
  beforeSendTransaction: scrubEvent,
  beforeSendLog(log) {
    return log.message.startsWith('goported.server.') ? log : null;
  },
}), handler);
