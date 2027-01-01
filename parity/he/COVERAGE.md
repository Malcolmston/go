# Measured he surface

Pinned upstream: `he@2.0.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `encode` | `Encode` |
| `decode` | `Decode` |
| `escape` | `Escape` |
| `unescape` | `Unescape` |

Numeric hexadecimal or decimal entity encoding, optional encoding of all characters, optional unescaped HTML-special symbols, HTML5 text-context decoding via Go html.UnescapeString, and he-style HTML escaping of the six unsafe symbols.

See [API deviations](../../he/API-DEVIATIONS.md). Full symbol coverage is not claimed.
