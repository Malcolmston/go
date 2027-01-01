# Measured mustache surface

Pinned upstream: `mustache@4.2.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `render` | `Render` |
| `escape` | `Escape` |

Default curly tags, dotted lookups over JSON-like maps, escaped and unescaped variables, comments, lists, truthy sections, inverted sections, nested context fallback and standalone section/comment lines.

See [API deviations](../../mustache/API-DEVIATIONS.md). Full symbol coverage is not claimed.
