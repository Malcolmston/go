# Measured json5 surface

Pinned upstream: `json5@2.2.3`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |

Parse objects, arrays, comments, trailing commas, single and double quoted strings, identifier keys, escaped strings and line continuation, decimal and hexadecimal finite numbers, booleans and null. Marshal emits standard JSON (also valid JSON5).

See [API deviations](../../json5/API-DEVIATIONS.md). Full symbol coverage is not claimed.
