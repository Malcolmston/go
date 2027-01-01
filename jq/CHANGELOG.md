# Changelog

## v0.2.0

- Move the Go module and imports to `goported.com/jq`. Existing GitHub-path releases remain unchanged.

All notable changes to this project are documented in this file. The format is
loosely based on [Keep a Changelog](https://keepachangelog.com/), and the
project aims to follow semantic versioning.

## [0.1.0] - 2026-07-24

Initial release: a jq 1.7 language implementation for Go, built entirely on the
standard library — no third-party modules, no cgo, no `require` directives.

### Added

- **Public API**: `Compile` (program to reusable `*Query`), `Eval` (compile and
  run in one call), `Query.Run` (collect every output), `Query.RunFunc`
  (streaming callback, stop by returning an error), and
  `Query.WithVariables` (bind `$name` values).
- **JSON bridge**: `Unmarshal` / `Marshal` decoding and encoding the jq value
  model — `nil`, `bool`, `float64`, `string`, `[]any`, `map[string]any`.
- **Errors**: `CompileError` (program, byte offset, message) and `RuntimeError`,
  wrapped sentinels usable with `errors.Is`.
- **Language**: identity, field/index/slice/iterate, pipe and comma, the
  alternative operator `//`, arithmetic and comparison, `and`/`or`/`not`,
  `if/then/elif/else/end`, `try/catch` and the `?` suffix, `reduce` and
  `foreach`, `as $x` bindings, user-defined functions with arguments, object and
  array construction with string interpolation, path expressions, and
  assignment (`=`, `|=`, `+=`, …, `del`).
- **Builtins**: the common library — length/keys/values/has/in, map/map_values/
  select/empty/error/type, sort/sort_by/group_by/unique/unique_by/min/max/
  min_by/max_by/add/any/all/range, math (floor/sqrt/pow/isnan/isinfinite/
  infinite/nan), string and regex builtins (tostring/tonumber/tojson/fromjson/
  ascii_downcase/ascii_upcase/explode/implode/split/join/ltrimstr/rtrimstr/
  startswith/endswith/test/match/capture/sub/gsub/splits), containment
  (contains/inside/index/rindex/indices), structure (flatten/to_entries/
  from_entries/with_entries/paths/leaf_paths/getpath/setpath/delpaths),
  generators (recurse/first/last/nth/limit/until/while/repeat), time
  (todate/fromdate/now), `env`, and the `@base64 @base64d @csv @tsv @html @uri
  @json @text @sh` format strings.
- **Upstream parity harness**: `upstream_parity_test.go` runs jq's own
  `tests/jq.test` and `tests/man.test` corpora, vendored under `testdata/` (see
  `testdata/UPSTREAM.md`), comparing decoded JSON values rather than strings.
  `tests/onig.test` is vendored but excluded from scoring — it pins Oniguruma
  behavior that Go's RE2-based `regexp` cannot reproduce.

### Known divergences

- Regular expressions use Go's `regexp` (RE2): no backreferences and no
  lookaround. This is a permanent, documented gap, not a bug.
- Numbers are IEEE-754 `float64`; jq 1.7's literal-preserving decimal number
  handling (`have_decnum`) is not reproduced.
