# Measured query-string surface

Pinned upstream: `query-string@10.0.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |
| `stringify` | `Stringify` |

Parse and stringify default repeated-key form or bracket-array form. Support UTF-8 percent-encoding, plus-as-space decoding, empty or bare keys, scalar and array values, sorted serialization, and optional omission of null/empty strings.

See [API deviations](../../querystring/API-DEVIATIONS.md). Full symbol coverage is not claimed.
