# Measured dotenv surface

Pinned upstream: `dotenv@18.0.10`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |

Parse strings, bytes and readers; support export directives, comments, equals/colon assignments, quoted and multiline values, empty values, CRLF, and duplicate keys.

See [API deviations](../../dotenv/API-DEVIATIONS.md). Full symbol coverage is not claimed.
