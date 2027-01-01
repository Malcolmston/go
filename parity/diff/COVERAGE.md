# Measured diff surface

Pinned upstream: `diff@10.0.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `diffChars` | `DiffChars` |
| `diffLines` | `DiffLines` |

DiffChars treats Unicode code points as character tokens. DiffLines retains record separators. Output groups contiguous unchanged, removed and added tokens, preserving counts and values, and reconstructs both original texts. Uses a bounded exact shortest insert/delete edit calculation.

See [API deviations](../../diff/API-DEVIATIONS.md). Full symbol coverage is not claimed.
