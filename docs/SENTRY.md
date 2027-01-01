# GoPorted observability
Production project: malcolm-w2/goported (Sentry Next.js).
Vercel: NEXT_PUBLIC_SENTRY_DSN is the public ingestion DSN; SENTRY_AUTH_TOKEN is a sensitive build-only CI token for source maps. Never commit a token. GitHub main deploys production through the existing Vercel workflow.

Errors and request exceptions are captured from client, server, and edge with request data and user fields removed. Error type and stack frames are preserved; raw error message text is not retained. Automated traces sample 10% for cost control. API logs report route, method, response status and duration, not payloads. No uptime monitor is configured.

Anonymous interaction analytics run by default when a public Sentry DSN is configured. This records page views, visible page dwell, anonymous session heartbeats, control structure, React component annotations and viewport-visible component dwell without recording entered text. It respects global privacy control and do-not-track. Session replay is limited to previous explicit opt-ins. It samples 10% of those sessions and all of their error sessions. Text, inputs, media, editors and forms are masked/blocked. Custom replay network and console events are not retained. Anonymous sessions are not identities or eye tracking.

Use Sentry Logs to filter goported.interaction, goported.page_view, goported.page_dwell, goported.session_heartbeat, goported.component_dwell, and goported.server.request. Group by route, component, or session_id. Dwell values are cumulative per page visit; use the latest/max rather than summing heartbeat values. Review Replay and Performance for sampled sessions and traces.
