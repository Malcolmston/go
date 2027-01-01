# Measured cron-parser surface

Pinned upstream: `cron-parser@5.12.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `CronExpressionParser.parse().next()` | `Next` |
| `CronExpressionParser.parse().prev()` | `Prev` |

Numeric five/six-field expressions, wildcards, ranges, lists, steps, named days/months, calendar day equivalence and strict Next/Prev traversal.

See [API deviations](../../cronparser/API-DEVIATIONS.md). Full symbol coverage is not claimed.
