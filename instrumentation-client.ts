import * as Sentry from '@sentry/nextjs';
import { commonOptions, analyticsEvents, scrubEvent } from './src/telemetry';

Sentry.init({
  ...commonOptions,
  beforeSendTransaction: scrubEvent,
  // Replay is installed only when a visitor explicitly enables analytics.
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  beforeSendLog(log) {
    return analyticsEvents.has(log.message) ? log : null;
  },
});
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
