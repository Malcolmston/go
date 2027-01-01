# Measured coverage

Pinned upstream: `micromatch@4.0.8`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Match lists against positive and negative glob patterns, test individual strings, all/some matching, and options for dot and case handling.

Implements the common glob subset through the separately published minimatch port; complex extglobs, capture groups, regex conversion, ignore options and arbitrary Bash behavior are not implemented.

See [API deviations](../../micromatch/API-DEVIATIONS.md).
