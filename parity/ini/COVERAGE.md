# Measured ini surface

Pinned upstream: `ini@7.0.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |
| `stringify` | `Stringify` |

Parse comments, sections with dotted nesting, assignments, quoted values, boolean/null values, bare flags, escaped comment markers, and array assignments. Stringify a supported JSON-shaped map with sorted keys and nested sections.

See [API deviations](../../ini/API-DEVIATIONS.md). Full symbol coverage is not claimed.
