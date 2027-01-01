# Measured coverage

Pinned upstream: `quick-lru@8.0.0`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Generic two-generation cache supporting set, get, peek, has, delete, clear, and logical size.

TTL, resize, eviction callbacks, and iteration APIs are not implemented. Size reflects the bounded logical count while a prior generation may temporarily retain entries.

See [API deviations](../../quicklru/API-DEVIATIONS.md).
