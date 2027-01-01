# Measured validator surface

Pinned upstream: `validator@13.15.35`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `isEmail` | `IsEmail` |
| `isUUID` | `IsUUID` |
| `isIP` | `IsIP` |
| `isInt` | `IsInt` |
| `isNumeric` | `IsNumeric` |
| `isHexColor` | `IsHexColor` |
| `isJSON` | `IsJSON` |
| `isBase64` | `IsBase64` |
| `isAlpha` | `IsAlpha` |
| `isAlphanumeric` | `IsAlphanumeric` |
| `isBoolean` | `IsBoolean` |
| `isEmpty` | `IsEmpty` |
| `isLength` | `IsLength` |
| `contains` | `Contains` |
| `equals` | `Equals` |

ASCII-default character validators, email addresses in the ASCII dot-atom form, UUIDs (including nil and max), IPv4/IPv6, signed decimal integers/numbers, hex color strings, JSON objects/arrays, base64, booleans, length and string comparisons.

See [API deviations](../../validator/API-DEVIATIONS.md). Full symbol coverage is not claimed.
