# Measured coverage

Pinned upstream: `p-limit@7.3.3`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

FIFO-admitted asynchronous task limiter with bounded active tasks, pending/active counters and once-only result delivery.

Go functions and result channels replace JavaScript promises. Dynamic concurrency setter, map convenience API, queue clearing, and AbortSignal semantics are not included. Exact timing and task scheduling order are not claimed.

See [API deviations](../../plimit/API-DEVIATIONS.md).
