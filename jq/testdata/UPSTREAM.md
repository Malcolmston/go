# Vendored upstream conformance corpus

These files are copied **verbatim** from the upstream jq project so that
`upstream_parity_test.go` can measure this port against jq's own test suite.

- **Upstream project:** [jqlang/jq](https://github.com/jqlang/jq)
- **Commit SHA:** `2d410d6d86be7f685ad28e5cffac0248aa47664c` (`master`)
- **Retrieved:** 2026-07-24

## Files

| File | Source URL | Scored? |
| --- | --- | --- |
| `jq.test` | https://raw.githubusercontent.com/jqlang/jq/master/tests/jq.test | **yes** — this is the headline parity score |
| `man.test` | https://raw.githubusercontent.com/jqlang/jq/master/tests/man.test | yes, reported separately (examples from the jq manual) |
| `onig.test` | https://raw.githubusercontent.com/jqlang/jq/master/tests/onig.test | **no — excluded from scoring** |

### Why `onig.test` is excluded

`onig.test` exercises jq's Oniguruma regular-expression engine. This port uses
the Go standard library's `regexp` package, which implements **RE2**: it has no
backreferences and no lookaround, and its zero-width / global-match semantics
differ from Oniguruma's in the exact ways that file is designed to pin down.
Those cases cannot be satisfied without a third-party or cgo regex engine, which
the family rules forbid (standard library only, no cgo). The file is vendored
for reference and documentation only; the parity harness never runs it, and it
contributes nothing — positive or negative — to the reported score.

## Format

`jq.test` and `man.test` are flat text records:

```
program
input (one JSON value)
expected output value      # zero or more lines, one JSON value per line
                           # blank line ends the record
```

Lines beginning with `#` are comments. A record may instead begin with the
directive `%%FAIL` (optionally `%%FAIL IGNORE MSG`), in which case the next line
is a program that must fail to compile and the remaining lines are the error
message upstream jq produces. This port asserts only that compilation fails —
error message text is intentionally not compared, since it embeds jq's own
C-implementation wording and column offsets.

## License

jq is Copyright (C) 2012 Stephen Dolan, and is distributed under the MIT
license. The vendored test files remain under jq's license; see
<https://github.com/jqlang/jq/blob/master/COPYING> for the full text. Their
inclusion here is for conformance testing only and does not imply any
affiliation with or endorsement by the jq project.
