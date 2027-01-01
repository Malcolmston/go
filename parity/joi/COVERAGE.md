# Measured joi surface

Pinned upstream: `joi@18.3.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Joi string schema.validate` | `Schema.Validate / IsValid` |
| `Joi length schema.validate` | `Schema.Validate / IsValid` |
| `Joi number schema.validate` | `Schema.Validate / IsValid` |
| `Joi integer schema.validate` | `Schema.Validate / IsValid` |
| `Joi boolean schema.validate` | `Schema.Validate / IsValid` |
| `Joi array schema.validate` | `Schema.Validate / IsValid` |
| `Joi person schema.validate` | `Schema.Validate / IsValid` |
| `Joi nullable schema.validate` | `Schema.Validate / IsValid` |
| `Joi required schema.validate` | `Schema.Validate / IsValid` |
| `Joi unknown schema.validate` | `Schema.Validate / IsValid` |

Strict typed string, numeric, Boolean, array and object validators; minimum/maximum constraints, integer checks, optional and nullable object fields, and nested shape validation.

See [API deviations](../../joi/API-DEVIATIONS.md). Full symbol coverage is not claimed.
