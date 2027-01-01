# Measured coverage

Pinned upstream: `eventemitter3@5.0.4`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Synchronous string-named events, listener order, once listeners, subscription removal, listener counts, event names, and remove-all.

JavaScript this/context binding, symbol events and dynamic listener function identity are not supported; Go subscription IDs replace function identity.

See [API deviations](../../eventemitter3/API-DEVIATIONS.md).
