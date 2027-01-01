# Measured coverage

Pinned upstream: `nanoid@6.0.2`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Cryptographically secure URL-safe IDs with configurable length and custom ASCII alphabets; explicit length limits and unbiased rejection sampling.

ASCII alphabets of 1–255 bytes and sizes 0–4096 only. Random IDs are tested by length and alphabet membership, not identical values.

See [API deviations](../../nanoid/API-DEVIATIONS.md).
