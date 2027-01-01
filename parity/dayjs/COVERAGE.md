# Measured dayjs surface

Pinned upstream: `dayjs@1.11.23`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `dayjs.toISOString` | `Parse` |
| `valueOf` | `UnixMillis` |
| `add` | `Add` |
| `subtract` | `Subtract` |
| `startOf` | `StartOf` |
| `endOf` | `EndOf` |
| `diff` | `Diff` |
| `isBefore` | `Before` |
| `isAfter` | `After` |
| `isSame` | `Equal` |
| `format` | `Format` |

ISO date/time parsing to UTC, epoch milliseconds, immutable integral calendar and time additions/subtractions, UTC start/end boundaries, fixed-duration differences, basic pattern formatting and comparisons.

See [API deviations](../../dayjs/API-DEVIATIONS.md). Full symbol coverage is not claimed.
