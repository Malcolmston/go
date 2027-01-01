# toml — parity coverage

- **Upstream oracle:** Python 3.12.16 tomllib, TOML 1.0.
- **Go port:** `github.com/malcolmston/go/toml` (working tree).
- **Reproduce:** `GOWORK=off python parity/run.py`.

The initial corpus compares parsed values and acceptance/rejection, not exact error text or full conformance. See [API-DEVIATIONS.md](../../toml/API-DEVIATIONS.md).

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `tomllib.loads` | `Parse` | differs | `scalar-0`, `scalar-1`, `scalar-2`, `scalar-3`, `scalar-4`, `scalar-5`, `scalar-6`, `scalar-7`, `scalar-8`, `scalar-9`, `scalar-10`, `scalar-11`, `scalar-12`, `scalar-13`, `scalar-14`, `scalar-15`, `scalar-16`, `scalar-17`, `string-0`, `string-1`, `string-2`, `string-3`, `string-4`, `string-5`, `string-6`, `string-7`, `string-8`, `string-9`, `collection-0`, `collection-1`, `collection-2`, `collection-3`, `collection-4`, `collection-5`, `collection-6`, `collection-7`, `collection-8`, `collection-9`, `table-0`, `table-1`, `table-2`, `table-3`, `table-4`, `table-5`, `table-6`, `table-7`, `table-8`, `table-9`, `invalid-0`, `invalid-1`, `invalid-2`, `invalid-3`, `invalid-4`, `invalid-5`, `invalid-6`, `invalid-7`, `invalid-8`, `invalid-9`, `invalid-10`, `invalid-11`, `invalid-12`, `invalid-13`, `invalid-14`, `invalid-15`, `invalid-16`, `invalid-17`, `invalid-18`, `invalid-19`, `invalid-20`, `invalid-21`, `invalid-22`, `invalid-23`, `invalid-24`, `invalid-25`, `invalid-26`, `invalid-27`, `invalid-28`, `unsupported-0`, `unsupported-1`, `unsupported-2`, `unsupported-3`, `unsupported-4` |
