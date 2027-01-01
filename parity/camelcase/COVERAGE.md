# Measured camelcase surface

Pinned upstream: `camelcase@10.0.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `camelCase` | `Convert` |
| `camelCase (array input)` | `Join` |

Split common whitespace, underscore, hyphen and period separators, detect lower-to-upper boundaries and acronym-to-word transitions, support PascalCase and preserving uppercase acronyms, with Unicode simple-case mapping.

See [API deviations](../../camelcase/API-DEVIATIONS.md). Full symbol coverage is not claimed.
