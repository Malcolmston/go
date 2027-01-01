import * as Sentry from '@sentry/nextjs';
import { commonOptions, scrubEvent } from './src/telemetry';
Sentry.init({
  ...commonOptions,
  beforeSendTransaction: scrubEvent,
  beforeSendLog(log) {
    // Allow only application-owned structured operational logs.
    return log.message.startsWith('goported.server.') ? log : null;
  },
});
