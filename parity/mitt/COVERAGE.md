# Measured coverage

Pinned upstream: `mitt@3.0.1`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Typed-by-Go synchronous event bus with string events, wildcard callbacks, subscription removal and ordered callback dispatch.

Go listener tokens replace handler identity; symbols and direct mutation of the underlying JS Map are not exposed.

See [API deviations](../../mitt/API-DEVIATIONS.md).
