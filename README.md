# yaml

A YAML 1.2 library for Go: a parser, a decoder, an emitter, and a
comment-preserving document model, in the spirit of PyYAML and js-yaml. It is
built entirely on the Go standard library: no third-party modules, no cgo, no
`require` directives.

## Features

- **`Marshal` / `Unmarshal`** for the one-shot cases, mapping YAML onto Go
  structs, maps, slices, and `any`.
- **Streaming multi-document I/O**: `NewDecoder(r).Decode(&v)` walks a `---`
  separated stream and returns `io.EOF` after the last document;
  `NewEncoder(w)` writes one, with `SetIndent` and `Close`.
- **Full block and flow syntax**: block and flow mappings and sequences,
  explicit keys (`? `/`: `), block scalars (`|` and `>`) with chomping
  (`-`/`+`) and explicit indent indicators, single- and double-quoted scalars
  with the full escape table, and plain scalars.
- **Anchors, aliases, and merge keys** (`&a`, `*a`, `<<`), with an
  alias-expansion budget so a "billion laughs" document is rejected instead of
  exhausting memory.
- **YAML 1.2 core-schema tag resolution**: `null`/`~`, `true`/`false`,
  decimal/octal/hex integers, floats including `.inf` and `.nan`, and strings —
  plus explicit tags (`!!str`, `!!int`, `!!binary`, …) when you spell them out.
- **`Node`**: a lossless document model carrying `Kind`, `Tag`, `Value`,
  `Anchor`, `Style`, `Line`/`Column`, and `HeadComment` / `LineComment` /
  `FootComment`, with `Node.Decode` and `Node.Encode` for round-tripping a
  file while keeping its comments and layout.
- **Struct tags**: `yaml:"name,omitempty"`, `yaml:"-"`, `yaml:",inline"`,
  `yaml:",flow"`.
- **`TypeError`**, which collects per-field decode failures instead of
  aborting the whole decode, and wrapped sentinel errors (`ErrSyntax`,
  `ErrUnknownAnchor`, `ErrAliasBomb`, `ErrTypeMismatch`, …) usable with
  `errors.Is`.
- **`Marshaler` / `Unmarshaler`** interfaces, plus `encoding.TextMarshaler` /
  `TextUnmarshaler` support, for custom types.

## Install

```sh
go get github.com/malcolmston/yaml
```

Requires Go 1.24 or newer.

## Usage

### Unmarshal

```go
type Server struct {
    Host    string        `yaml:"host"`
    Port    int           `yaml:"port"`
    Tags    []string      `yaml:"tags,omitempty"`
    Timeout time.Duration `yaml:"-"`
}

var s Server
err := yaml.Unmarshal([]byte(`
host: example.com
port: 8080
tags: [prod, edge]
`), &s)
```

Decoding into an `any` gives you `map[string]any`, `[]any`, `string`, `bool`,
`int`, `float64`, and `nil`.

### Marshal

```go
out, err := yaml.Marshal(Server{Host: "example.com", Port: 8080})
// host: example.com
// port: 8080
```

### Decoder streams

```go
dec := yaml.NewDecoder(f)
for {
    var doc map[string]any
    err := dec.Decode(&doc)
    if errors.Is(err, io.EOF) {
        break
    }
    if err != nil {
        return err
    }
    handle(doc)
}
```

### Encoder streams

```go
enc := yaml.NewEncoder(w)
enc.SetIndent(2)
for _, doc := range docs {
    if err := enc.Encode(doc); err != nil {
        return err
    }
}
if err := enc.Close(); err != nil { // flushes and finalizes the stream
    return err
}
```

### Node round-trip with comments

```go
src := []byte(`
# service configuration
host: example.com # the public name
port: 8080
`)

var doc yaml.Node
if err := yaml.Unmarshal(src, &doc); err != nil {
    return err
}

// doc.Kind == yaml.DocumentNode; doc.Content[0] is the mapping.
mapping := doc.Content[0]
mapping.Content[1].SetString("example.net") // rewrite the host value

out, err := yaml.Marshal(&doc) // comments and styles are preserved
```

`Node.Decode` and `Node.Encode` move between a subtree and a Go value, so you
can edit one key of a large configuration file without reformatting the rest:

```go
var port int
_ = mapping.Content[3].Decode(&port)
_ = mapping.Content[3].Encode(port + 1)
```

### Errors

```go
var terr *yaml.TypeError
if errors.As(err, &terr) {
    for _, msg := range terr.Errors { // one entry per bad field
        log.Println(msg)
    }
}
if errors.Is(err, yaml.ErrSyntax) { /* malformed input */ }
```

## YAML 1.2 core schema vs YAML 1.1 booleans

This package implements the **YAML 1.2 core schema**, not YAML 1.1. The
practical difference bites in exactly one place most people notice: the only
booleans are `true` and `false` (in any capitalization: `True`, `TRUE`). The
YAML 1.1 spellings `yes`, `no`, `on`, `off`, `y`, `n` — the famous "Norway
problem", where `country: NO` silently became `false` — are plain **strings**
here, matching YAML 1.2, Go's `go-yaml` v3, and js-yaml's default schema, and
differing from PyYAML's `yaml.safe_load`, which still defaults to YAML 1.1.

Two related 1.1-isms are likewise absent from the core schema: sexagesimal
numbers (`12:30` is a string, not `750`) and `0`-prefixed octals (1.2 spells
octal `0o17`; a bare `017` is an integer `17` under the core schema's decimal
rule as most 1.2 implementations resolve it). Timestamps are not core-schema
types either, though this package will decode an RFC 3339 scalar into a
`time.Time` when the destination field has that type.

## Hostile input

YAML is very often parsed from something a user or a CI job supplied, so the
classic attacks on YAML implementations are bounded here and tested under a
wall-clock deadline in `security_test.go`.

- **Alias-expansion bombs ("billion laughs").** `Decode` counts the nodes it
  visits and stops at `1 << 21` with an error wrapping `ErrAliasBomb`. The
  canonical 9×9 bomb — about 400 bytes that expand to 3.5 billion scalars — is
  rejected in milliseconds. The budget is a package constant, not an option,
  so it cannot be turned off by a caller.
- **Unbounded nesting.** Every recursive construct (block sequences, block
  mappings, explicit keys, flow collections, node properties) shares one depth
  counter capped at 1000 levels; past that the parser returns a `SyntaxError`.
  This matters more than a normal limit check: a Go stack overflow is a *fatal*
  runtime error that `recover` cannot catch, so an unbounded parser recursion
  on attacker input takes the whole process down rather than returning an
  error. The decoder and the emitter carry their own, higher (10 000) bounds,
  because `Node.Content` and `Node.Alias` are exported and a tree handed to
  them need not have come from the parser.
- **Cyclic references.** The parser registers an anchor only once its node is
  complete, so `&a [*a]` is an unknown-anchor error and no tree returned by
  `Parse` can contain a cycle. A cycle built by hand is still handled: decoding
  reports `ErrAliasBomb`, emitting reports `ErrUnsupportedType`, and
  `Node.ShortTag` follows a bounded chain.
- **Ill-formed encodings.** A stream that is not well-formed UTF-8 is rejected
  outright rather than being silently rewritten with replacement characters.
- **There is no unsafe load.** Unlike PyYAML's `yaml.load`, no tag in this
  package selects a Go type to instantiate or code to run.
  `!!python/object/apply:os.system [...]` is data here, and there is no
  "unsafe" mode to accidentally default to. The tags that resolve to a Go type
  beyond the core schema are the fixed set `!!binary` and `!!timestamp`.

None of this makes a parser safe against unbounded *input* — read your input
with an `io.LimitReader` if it comes off a network.

## Testing

```sh
go test ./...                                            # unit, example and parity tests
go test -run FuzzUnmarshal -fuzz FuzzUnmarshal           # also FuzzMarshalRoundTrip, FuzzParseNodeTree
```

The three fuzz targets in `fuzz_test.go` assert, respectively, that `Parse`,
`Unmarshal` and `Decoder` agree on whether an input is valid; that anything the
package can read it can write and read back as the same value with the same
scalar *types*; and that every tree `Parse` produces re-parses after being
emitted. Inputs found by a fuzzing run are checked into `testdata/fuzz` and
replayed by a plain `go test`.

## Parity

Parity is measured against the
[YAML Test Suite](https://github.com/yaml/yaml-test-suite) — the canonical,
language-agnostic YAML conformance corpus used to score PyYAML, libyaml,
js-yaml, SnakeYAML, and go-yaml at <https://matrix.yaml.info/>.

**Measured: 372 of 373 vendored upstream cases pass (99.7%)** — 278/279 value
cases and 94/94 error cases. Re-measured 2026-08-05; unchanged from the
2026-07-24 measurement.

Against the *whole* upstream corpus of 402 cases the figure is **372/402
(92.5%)**. The two numbers differ only because 29 upstream cases are not
assertable through this package's public API (see below); none of the 29 is a
known failure. Both numbers are recorded in `parity.json`.

The corpus is vendored under `testdata/yaml-test-suite/` and executed by
`upstream_parity_test.go`; `testdata/UPSTREAM.md` records the exact commit,
the retrieval date, the suite's MIT attribution, and the full list of
included and excluded cases. 29 of the 402 upstream cases are excluded because
they ship neither an expected value (`in.json`) nor an `error` marker, so there
is nothing to assert against without an event-stream API — this package
deliberately does not expose one.

The number above is the real, unrounded output of `go test` and is re-measured,
not asserted; `parity.json` carries the same figure. It is not 100%, and it is
not a claim of full YAML 1.2 conformance. The honest caveats:

- **The one failing case is `565N` (Construct Binary).** An explicit `!!binary`
  scalar is decoded here to its decoded bytes (the same choice go-yaml makes),
  while the suite's `in.json` keeps the base64 source text, so the two
  representations are not comparable. It is listed in the `knownGaps` allowlist
  of `upstream_parity_test.go` with that reason: allowlisted cases still run
  and are still counted as failures in the score above, they simply do not fail
  CI.
- **The measured slice is the JSON-comparable slice.** 279 value cases and 94
  error cases are scored; the 29 upstream cases with neither an `in.json` nor
  an `error` marker are not run at all (see the exclusion list in
  `testdata/UPSTREAM.md`). Those are mostly complex mapping keys, empty keys,
  and tag- or anchor-only empty nodes — real YAML this package is *not*
  scored on.
- **Nothing here checks the event stream.** The suite's `test.event` files
  assert parser events (node boundaries, styles, implicit vs explicit
  documents); this package exposes no streaming-event API, so a document can
  decode to the right value while differing from upstream in how it was
  structured internally.
- **Emitting is not scored at all.** The suite's `out.yaml` / `emit.yaml` files
  are not vendored, so `Marshal` and `Encoder` output is covered only by this
  package's own unit tests, not by upstream parity.
- **Development was driven by this same corpus**, so treat the score as a
  conformance floor for the behavior it measures rather than as an independent
  audit.
- **YAML 1.1-only syntax is out of scope by design** (see the schema section
  above), as are `!!python/*`-style language-specific tags.

Contributions that close any of these gaps should move the number in
`parity.json`, which must always be a re-measured value.

## License

MIT. See [LICENSE](LICENSE).

This is an independent, clean-room re-implementation written against the YAML
1.2 specification. It is not affiliated with, endorsed by, or derived from
PyYAML, js-yaml, libyaml, or go-yaml; those projects are referenced only as
prior art and, in the case of the shared YAML Test Suite, as a common
conformance target.
