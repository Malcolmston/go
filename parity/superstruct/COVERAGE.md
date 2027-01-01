# Measured superstruct surface

Pinned upstream: `superstruct@2.0.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Superstruct string is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct length is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct number is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct integer is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct boolean is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct array is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct person is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct nullable is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct required is(value, struct)` | `Schema.Validate / IsValid` |
| `Superstruct unknown is(value, struct)` | `Schema.Validate / IsValid` |

Strict typed string, numeric, Boolean, array and object validators; minimum/maximum constraints, integer checks, optional and nullable object fields, and nested shape validation.

See [API deviations](../../superstruct/API-DEVIATIONS.md). Full symbol coverage is not claimed.
