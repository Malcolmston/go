# jsonpatch

An independent, dependency-free Go implementation of JSON Patch (RFC 6902)
and JSON Pointer (RFC 6901), modeled on
[fast-json-patch](https://github.com/Starcounter-Jack/JSON-Patch).
The parity reference is the real npm release **fast-json-patch@3.1.1**.

This initial implementation covers the six JSON Patch operations, comparison,
pointer resolution and validation on ordinary JSON values. It is not a
JavaScript proxy/observer API or a claim of full RFC conformance.

## Use

Install the initial standalone release:

```sh
go get github.com/malcolmston/jsonpatch@v0.1.0
```

```go
import "github.com/malcolmston/jsonpatch"

document := map[string]any{
    "todos": []any{"write docs"},
    "count": 1,
}
result, err := jsonpatch.ApplyPatch(document, []jsonpatch.Operation{
    {Op: "test", Path: "/count", Value: 1},
    {Op: "add", Path: "/todos/-", Value: "ship release"},
    {Op: "replace", Path: "/count", Value: 2},
})
if err != nil {
    return err
}
_ = result.NewDocument
// document still contains its original values.
```

Run the complete example with `go run ./examples/basic`.

## API

| Function | Description |
|---|---|
| `ApplyPatch(document, patch, ...Options)` | Applies a sequence; returns final document and per-operation results. |
| `ApplyOperation(document, operation, ...Options)` | Applies one operation. |
| `Validate(patch, ...document)` | Validates operation structure, and optionally resolves against a document. |
| `Compare(before, after, ...invertible)` | Generates a deterministic patch that transforms the first JSON value into the second; optionally includes test guards. |
| `GetValueByPointer(document, pointer)` | Resolves a pointer; returns the referenced value. |
| `EscapePointerSegment(key)` | Escapes an object key for inclusion in a pointer. |
| `DeepClone(value)` | Copies accepted JSON values. |

Pass `Options{MutateDocument: true}` to opt into mutation. Because Go slice
headers and root values may be replaced, use the returned `NewDocument` in
either mode. Mutable mode may leave changes from successful earlier operations
if a later operation fails; use the default copy mode for transactional isolation.
Patch values are always copied. `GetValueByPointer` returns a reference to an
existing object/slice; use `DeepClone` if an independent value is needed.

Use Go `map[string]any`, `[]any`, nil, booleans, strings, finite built-in
numeric types, and valid `json.Number` values. Decode JSON with
`json.Decoder.UseNumber()` if precision for large integers matters.
Programmatic `Operation{Op: "add", Path: "/x", Value: nil}` is explicit
JSON null. JSON-decoded operations distinguish missing value fields from null.

Errors implementing `*jsonpatch.PatchError` include `Name` and zero-based
`Index` (the actual failing operation). For example:

```go
var pe *jsonpatch.PatchError
if errors.As(err, &pe) {
    fmt.Println(pe.Name, pe.Index)
}
```

## Upstream comparison

```sh
go test -race ./...
go vet ./...
cd parity
npm ci
npm run parity
```

The harness invokes the actual npm package and a compiled Go runner on the same
146 cases, covering successful operations and validation failures. It compares
final documents, operation metadata, input mutation, generated patches, pointer
values, and named error categories and indices. See
[`parity/parity.json`](parity/parity.json) for measured counts and
[`API-DEVIATIONS.md`](API-DEVIATIONS.md) for deliberate differences.

The Go package has no non-standard dependencies. Node/npm are only needed for
the parity harness. The code is original and MIT-licensed; upstream names are
used for compatibility identification, not to imply affiliation.


## Go collection

This library is part of [Malcolmston/go](https://github.com/Malcolmston/go). The standalone import path supersedes the initial aggregator-only module path. The initial test corpus is scoped, not full upstream conformance.
