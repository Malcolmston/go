import * as Sentry from '@sentry/nextjs';
import { commonOptions, analyticsEvents, scrubEvent } from './src/telemetry';

Sentry.init({
  ...commonOptions,
  beforeSendTransaction: scrubEvent,
  // Replay remains limited to previous explicit opt-ins. Usage metrics are independent.
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  beforeSendLog(log) {
    return analyticsEvents.has(log.message) ? log : null;
  },
});
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
