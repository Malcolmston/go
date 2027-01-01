# Measured decamelize surface

Pinned upstream: `decamelize@7.0.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `decamelize` | `Convert / WithSeparator` |

Detect lower-to-upper and digit-to-upper boundaries and acronym-to-word transitions. Support default underscore, custom separators (including empty), preserved uppercase acronyms, and Unicode simple-case folding.

See [API deviations](../../decamelize/API-DEVIATIONS.md). Full symbol coverage is not claimed.
