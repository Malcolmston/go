# Measured yup surface

Pinned upstream: `yup@1.7.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Yup string schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup length schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup number schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup integer schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup boolean schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup array schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup person schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup nullable schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup required schema.isValidSync` | `Schema.Validate / IsValid` |
| `Yup unknown schema.isValidSync` | `Schema.Validate / IsValid` |

Strict typed string, numeric, Boolean, array and object validators; minimum/maximum constraints, integer checks, optional and nullable object fields, and nested shape validation.

See [API deviations](../../yup/API-DEVIATIONS.md). Full symbol coverage is not claimed.
