import * as Sentry from '@sentry/nextjs';
import { commonOptions, analyticsEvents, scrubEvent } from './src/telemetry';
import { privacySignal } from './src/browserTelemetry';

const profiling = Boolean(commonOptions.dsn) && !privacySignal();

Sentry.init({
  ...commonOptions,
  beforeSendTransaction: scrubEvent,
  // The JS Self-Profiling API runs only on supported browsers and sampled traces.
  integrations: profiling ? [Sentry.browserProfilingIntegration()] : [],
  profileSessionSampleRate: profiling ? 0.1 : 0,
  profileLifecycle: 'trace',
  // Replay remains limited to previous explicit opt-ins. Usage metrics are independent.
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  beforeSendLog(log) {
    return analyticsEvents.has(log.message) ? log : null;
  },
});
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
