# joi

Composable strict data validation in Go.

A deliberate, scoped, independently implemented Go API inspired by the documented joi functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/joi@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Strict typed string, numeric, Boolean, array and object validators; minimum/maximum constraints, integer checks, optional and nullable object fields, and nested shape validation.

## Upstream parity

Upstream: [joi 18.3.2](https://github.com/hapijs/joi) (BSD-3-Clause). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
