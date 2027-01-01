# Measured coverage

Pinned upstream: `lru-cache@11.6.9`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Generic bounded cache with most-recently-used ordering, set/get/peek/has/delete/clear, and ordered keys and entries. Safe concurrent access.

Size is entry-count only; TTL, weighted entries, disposal hooks, fetch methods and stale values are not implemented. Keys must be comparable.

See [API deviations](../../lrucache/API-DEVIATIONS.md).
