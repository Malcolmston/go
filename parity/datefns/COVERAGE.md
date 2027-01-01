# Measured date-fns surface

Pinned upstream: `date-fns@4.4.0`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parseISO` | `Parse` |
| `getTime` | `UnixMillis` |
| `add*` | `Add` |
| `sub*` | `Subtract` |
| `startOf*` | `StartOf` |
| `endOf*` | `EndOf` |
| `differenceIn*` | `Diff` |
| `isBefore` | `Before` |
| `isAfter` | `After` |
| `isEqual` | `Equal` |
| `format` | `Format` |

ISO date/time parsing to UTC, epoch milliseconds, immutable integral calendar and time additions/subtractions, UTC start/end boundaries, fixed-duration differences, basic pattern formatting and comparisons.

See [API deviations](../../datefns/API-DEVIATIONS.md). Full symbol coverage is not claimed.
