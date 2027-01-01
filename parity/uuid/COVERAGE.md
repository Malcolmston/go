# Measured coverage

Pinned upstream: `uuid@14.0.3`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Canonical parsing, validation, version inspection, UUID v3/v5 namespaced hashes, secure v4 generation and deterministic construction from 16 random bytes.

Time-based v1/v6/v7 generation and buffer-offset overloads are not implemented.

See [API deviations](../../uuid/API-DEVIATIONS.md).
