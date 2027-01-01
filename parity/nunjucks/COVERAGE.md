# Measured nunjucks surface

Pinned upstream: `nunjucks@3.2.5`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Environment.renderString` | `Render` |

Nunjucks-style default HTML autoescape (optional override), simple data lookup, if/else/not and array for blocks, comments and selected filters.

See [API deviations](../../nunjucks/API-DEVIATIONS.md). Full symbol coverage is not claimed.
