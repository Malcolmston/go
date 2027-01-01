import * as Sentry from '@sentry/nextjs';
import { commonOptions, scrubEvent, serverIntegrations, serverSampleRate } from './src/telemetry';
Sentry.init({
  ...commonOptions,
  integrations: serverIntegrations,
  tracesSampler: serverSampleRate,
  beforeSendTransaction: scrubEvent,
  beforeSendLog(log) {
    // Allow only application-owned structured operational logs.
    return log.message.startsWith('goported.server.') ? log : null;
  },
});
