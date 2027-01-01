# Measured ejs surface

Pinned upstream: `ejs@7.0.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `render` | `Render` |
| `escapeXML` | `EscapeXML` |

Escaped <%= path %> and raw <%- path %> interpolation, dotted JSON-like map paths, comments, literal delimiters, closing whitespace controls, and EJS escapeXML.

See [API deviations](../../ejs/API-DEVIATIONS.md). Full symbol coverage is not claimed.
