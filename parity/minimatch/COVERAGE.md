# Measured coverage

Pinned upstream: `minimatch@11.0.33`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Slash-separated glob matching with *, ?, character classes, globstar, bounded brace alternatives, dot/nocase/base options, and leading negation.

No extglob, numeric brace ranges, Windows-specific paths, or complex Bash escape semantics. Limits protect against enormous patterns and expansion.

See [API deviations](../../minimatch/API-DEVIATIONS.md).
