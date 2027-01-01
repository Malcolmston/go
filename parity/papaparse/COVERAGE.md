# Measured papaparse surface

Pinned upstream: `papaparse@5.7.2`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `parse` | `Parse` |
| `unparse` | `Unparse` |

CSV row parsing and writing with explicit ASCII delimiter; LF, CRLF or CR record separators; embedded quoted newlines; doubled quote escaping; BOM stripping; skip-empty-lines option; configurable output line endings.

See [API deviations](../../papaparse/API-DEVIATIONS.md). Full symbol coverage is not claimed.
