# ini

Read and write INI configuration as nested Go values.

A deliberate, scoped, independently implemented Go API inspired by the documented ini functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/ini@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Parse comments, sections with dotted nesting, assignments, quoted values, boolean/null values, bare flags, escaped comment markers, and array assignments. Stringify a supported JSON-shaped map with sorted keys and nested sections.

## Upstream parity

Upstream: [ini 7.0.0](https://github.com/npm/ini) (ISC). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
