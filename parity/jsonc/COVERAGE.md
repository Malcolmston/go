# Measured jsonc-parser surface

Pinned upstream: `jsonc-parser@3.3.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |
| `stripComments` | `StripComments` |

Strip line and block comments while preserving comment-like text inside strings; optional replacement character; parse the resulting strict JSON with optional trailing commas.

See [API deviations](../../jsonc/API-DEVIATIONS.md). Full symbol coverage is not claimed.
