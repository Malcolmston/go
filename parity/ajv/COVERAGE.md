# Measured ajv surface

Pinned upstream: `ajv@8.21.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `new Ajv().compile(schema)(value)` | `Compile/Validate` |

Compile and Validate support boolean schemas, types, equality, object/array constraints, numeric and string rules, and logical composition.

See [API deviations](../../ajv/API-DEVIATIONS.md). Full symbol coverage is not claimed.
