# Measured liquidjs surface

Pinned upstream: `liquidjs@10.31.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Liquid.parseAndRenderSync` | `Render` |

Liquid-style unescaped values, simple path lookup, if/unless and array for blocks, comments and basic string/array filters.

See [API deviations](../../liquidjs/API-DEVIATIONS.md). Full symbol coverage is not claimed.
