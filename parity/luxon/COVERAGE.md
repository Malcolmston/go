# Measured luxon surface

Pinned upstream: `luxon@3.7.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `DateTime.fromISO` | `Parse` |
| `toMillis` | `UnixMillis` |
| `plus` | `Add` |
| `minus` | `Subtract` |
| `startOf` | `StartOf` |
| `endOf` | `EndOf` |
| `diff` | `Diff` |
| `comparison` | `Before` |
| `comparison` | `After` |
| `equals` | `Equal` |
| `toFormat` | `Format` |

ISO date/time parsing to UTC, epoch milliseconds, immutable integral calendar and time additions/subtractions, UTC start/end boundaries, fixed-duration differences, basic pattern formatting and comparisons.

See [API deviations](../../luxon/API-DEVIATIONS.md). Full symbol coverage is not claimed.
