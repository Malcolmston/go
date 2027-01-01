# GoPorted website monitoring

The website sends data to the Sentry project `malcolm-w2/goported`. Filter by the environment `cloudflare-production`. The Cloudflare Worker wrapper initializes the server SDK. Next.js initializes the browser SDK and handles server initialization in other runtimes. Keep the two server paths mutually exclusive.

The public ingestion DSN is `NEXT_PUBLIC_SENTRY_DSN` at build time and on the Worker. The deployment workflow uses `SENTRY_AUTH_TOKEN` only for source maps. Keep that credential out of runtime bindings, browser bundles, and the repository.

## What to look for

| Sentry view | Signals |
| --- | --- |
| Metrics | Counters for `goported.page_view`, `goported.interaction`, `goported.server.request`, `goported.server.failure` and `goported.ask.turn`. Millisecond distributions for `goported.page_dwell`, `goported.component_dwell`, `goported.server.duration` and `goported.ask.duration`. |
| Issues | Client and server exceptions, handled API 5xx responses grouped by route, method and status, and Ask stream failures. A 4xx, a cancelled stream, or a nonzero exit from a visitor's program is not itself a server exception. |
| Agents | `GoPorted Ask` turns with child model and tool spans. View model, tool, duration, status and token counts when reported by the provider. Local lookups and documentation searches do not call the model. |
| Profiles | Browser JavaScript CPU samples on compatible browsers. The site serves the `Document-Policy` header for JS profiling. Ten percent of eligible sessions participate, and the profiler runs during sampled traces. This does not install a native Node.js profiler on Cloudflare. |
| Replays | Masked DOM playback for sessions with prior explicit consent. Sample 10% of eligible sessions and retain error replays for eligible sessions. |
| Logs | Page views, interactions, component and page dwell, anonymous session heartbeats and server request summaries. Use the latest cumulative dwell value per page visit. |

## Sampling and data boundaries

Server traces for the Ask API are prioritized to keep the entire agent trace together. Other server routes inherit the upstream decision or sample 10%. The browser trace sample rate is 10%. Request duration measures the time to return a response. Ask duration measures the whole stream through completion, failure or cancellation.

Metric dimensions use fixed route templates, status codes, component names, control types and outcomes. Session IDs belong only to usage logs. The website respects Do Not Track and Global Privacy Control for usage metrics, profiling and replay. Replay blocks forms, chat messages, code, editors and playground output, drops custom network and console events, and rejects pages containing queries or fragments. No new visitors are automatically enrolled in replay.

The AI callbacks record fixed model and tool labels and numeric usage. They exclude prompts, answers, tool arguments and results. The shared scrubbers strip request contents, exception text, unapproved span attributes and dynamic URL data. Keep the correlation IDs used by Sentry for traces, profiles and replay. Do not enable a second automatic AI integration alongside the manual spans.

## Verification

Run the unit suite, both TypeScript checks and `pnpm cf:build`. Verify the Worker bundle with `pnpm exec wrangler versions upload --dry-run`. Test synthetic exceptions and privacy markers in an isolated browser with an intercepted transport. Check browser metrics, profile chunks and consent-gated replay envelopes. In production, check Sentry Metrics, Logs and the agent spans for a normal Ask request. Confirm that links and the streaming UI work before closing the release.
