# jq

A jq implementation for Go: the jq 1.8 query language — parser, evaluator, path
expressions, and the full builtin library — as an embeddable package. It is
built entirely on the Go standard library: no third-party modules, no cgo, no
`require` directives.

## Features

- **Language core**: identity `.`, field access `.foo` / `.["foo"]`, indexing,
  slicing `.[2:5]`, iteration `.[]`, pipe `|`, comma `,`, the alternative
  operator `//`, arithmetic and comparison operators, `and` / `or` / `not`,
  and optional access `?`.
- **Control flow**: `if/then/elif/else/end`, `try/catch`, `reduce`, `foreach`,
  `as $x` value bindings, and user-defined functions (`def f(a; b): ...;`) with
  arguments and recursion.
- **Construction**: object and array construction, string interpolation
  `"\(...)"`, and the `@text @json @csv @tsv @html @uri @urid @sh @base32
  @base32d @base64 @base64d` format strings (usable both as `@csv` and as
  `@base64 "..."`).
- **Paths and updates**: path expressions, `getpath` / `setpath` / `delpaths` /
  `del`, and the assignment operators `=`, `|=`, `+=`, `-=`, `*=`, `/=`, `%=`,
  `//=`.
- **Builtins**: `length keys keys_unsorted values has in map map_values select
  empty error type sort sort_by group_by unique unique_by min max min_by max_by
  add any all range floor sqrt pow tostring tonumber tojson fromjson
  ascii_downcase ascii_upcase explode implode split join ltrimstr rtrimstr
  startswith endswith test match capture sub gsub contains inside index rindex
  indices flatten to_entries from_entries with_entries paths leaf_paths getpath
  setpath delpaths env recurse first last nth limit until while repeat isnan
  isinfinite infinite nan todate fromdate now ascii splits tostream fromstream
  truncate_stream walk pick abs toarray trim ltrim rtrim IN INDEX JOIN ANY ALL
  builtins`, plus every function in C's `<math.h>` that jq exposes (`sqrt pow
  exp log lgamma tgamma erf frexp modf fma copysign nextafter jn yn` …).
- **Values** are plain Go values — `nil`, `bool`, `float64`, `string`, `[]any`,
  `map[string]any` — so results drop straight into `encoding/json` code.
- **Hardened against hostile input**: jq 1.8's value-depth limits are
  reproduced with upstream's bounds and wording (`Path too deep`,
  `Containment check too deep`, `Object merge too deep`, `Equality check too
  deep`, `Comparison too deep`, `Exceeds depth limit for parsing`), a
  pathologically nested *program* is a compile error rather than a stack
  overflow, and `FuzzCompile` / `FuzzUnmarshalMarshal` / `FuzzShFormat` assert
  that no input makes the package panic.
- **Errors** are wrapped sentinels usable with `errors.Is`: `CompileError`
  carries the program and the byte offset of the problem; `RuntimeError`
  carries the message a jq `error(...)` would print.

## Install

```sh
go get github.com/malcolmston/jq
```

Requires Go 1.24 or newer.

## Usage

### One-shot evaluation

```go
input, _ := jq.Unmarshal([]byte(`{"users":[{"name":"ada","age":36},{"name":"alan","age":41}]}`))

out, err := jq.Eval(`.users | map(select(.age > 40) | .name)`, input)
if err != nil {
    log.Fatal(err)
}
fmt.Println(out) // [[alan]]
```

### Compile once, run many times

```go
q, err := jq.Compile(`.[] | {id, total: (.items | add)}`)
if err != nil {
    var cerr *jq.CompileError
    if errors.As(err, &cerr) {
        log.Fatalf("bad program at offset %d: %s", cerr.Offset, cerr.Msg)
    }
}

for _, doc := range docs {
    values, err := q.Run(doc)
    // ...
}
```

### Streaming outputs

A jq program can emit any number of values; `RunFunc` hands them to a callback
as they are produced, and returning a non-nil error stops iteration early.

```go
q, _ := jq.Compile(`.log[] | select(.level == "error") | .msg`)

err := q.RunFunc(input, func(v any) error {
    b, _ := jq.Marshal(v)
    _, err := os.Stdout.Write(append(b, '\n'))
    return err
})
```

### Variables

```go
q, _ := jq.Compile(`.items | map(select(.price <= $budget))`)
q = q.WithVariables(map[string]any{"budget": 25.0})

out, _ := q.Run(input)
```

## Parity

Parity is measured against jq's own conformance corpus, vendored verbatim under
`testdata/` from [jqlang/jq](https://github.com/jqlang/jq) at commit
`2d410d6d86be7f685ad28e5cffac0248aa47664c` (see `testdata/UPSTREAM.md`).
`upstream_parity_test.go` compiles and runs every record and compares the
emitted values to the expected ones by **decoding both sides as JSON and deep
comparing** — never by string comparison, so number formatting differences can
never masquerade as conformance.

| Corpus | Records | Passing |
| --- | --- | --- |
| `tests/jq.test` | 550 | **527 (95.8%)** |
| `tests/man.test` (jq manual examples) | 232 | 230 (99.1%) |
| **Total (scored)** | **782** | **757 (96.8%)** |
| `tests/onig.test` | 50 | not run — see below |

Measured on 2026-08-05 against jq at the commit above; 25 records fail, every
one of them listed with a reason in `knownGaps`.

Run it yourself with `go test -run TestUpstreamParity -v ./...`; the test logs
the measured score for each corpus.

### Known gaps

- **Regular expressions are RE2, not Oniguruma.** jq links Oniguruma; this port
  uses the Go standard library's `regexp`, which implements RE2. RE2 guarantees
  linear-time matching by construction, and the price is that it has **no
  backreferences and no lookaround** (`\1`, `(?=...)`, `(?!...)`, `(?<=...)`,
  `(?<!...)`), and its zero-width and global-match semantics differ from
  Oniguruma's in corner cases. Programs using `test`, `match`, `capture`, `sub`,
  `gsub`, or `splits` with those constructs will fail to compile the pattern.
  This is a **permanent, documented divergence**: closing it would require cgo
  or a third-party engine, which the standard-library-only rule forbids.
  `tests/onig.test` exists precisely to pin down Oniguruma behavior, so it is
  vendored for reference and excluded from the score rather than counted as a
  pile of failures.
  No record in the two scored corpora currently fails for this reason — the
  Oniguruma-specific cases all live in `onig.test` — but the limitation is real
  for any program you write that needs those constructs.

The 25 remaining failures break down as follows.

| Failures | Category |
| --- | --- |
| 12 | **Module system.** `import` / `include` / `modulemeta` / `get_search_list` are outside the v0 scope. |
| 6 | **Non-JSON number literals.** `nan` / `Infinity` in test inputs, and `9E999999999`-style literals: this port follows the contract that every number is IEEE-754 `float64`, while jq preserves literal decimal text (`have_decnum`). |
| 2 | **Error message text.** jq's error strings are C-implementation wording; `try ... catch .` records that assert the exact message differ. `%%FAIL` records are asserted as "does not compile", not as an exact diagnostic. |
| 2 | **Environment**: `$ENV.PAGER` / `env.PAGER` depend on the upstream runner's environment. |
| 1 | **Error detection.** One `%%FAIL` program (an unbound `$bar`) compiles here; the reference is rejected when the query runs, because `WithVariables` may still supply it. |
| 1 | **Nested-`def` scoping.** A later `def f:` whose body names an earlier `g` resolves to itself here, so the program diverges. |
| 1 | **`inputs`**, which needs an input stream this package does not have. |

The remaining failures are tracked as an explicit `knownGaps` allowlist in
`upstream_parity_test.go`, each with a reason. Allowlisted records are still
executed and still counted, so the score above is the honest measured one — the
allowlist only keeps CI green, it never inflates the number.

## License

MIT — see [LICENSE](LICENSE).

This is an independent re-implementation of the jq query language. It is not
affiliated with, endorsed by, or derived from the source code of
[jqlang/jq](https://github.com/jqlang/jq); only jq's test corpus is vendored,
under jq's MIT license, for conformance measurement.
