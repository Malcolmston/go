# jsonc

Read JSON with C-style comments and optional trailing commas.

A deliberate, scoped, independently implemented Go API inspired by the documented jsonc-parser functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/jsonc@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Strip line and block comments while preserving comment-like text inside strings; optional replacement character; parse the resulting strict JSON with optional trailing commas.

## Upstream parity

Upstream: [jsonc-parser 3.3.1](https://github.com/microsoft/node-jsonc-parser) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
