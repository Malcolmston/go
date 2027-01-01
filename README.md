# json5

Parse JSON5 configuration values with a recursive-descent Go parser.

A deliberate, scoped, independently implemented Go API inspired by the documented json5 functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/json5@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Parse objects, arrays, comments, trailing commas, single and double quoted strings, identifier keys, escaped strings and line continuation, decimal and hexadecimal finite numbers, booleans and null. Marshal emits standard JSON (also valid JSON5).

## Upstream parity

Upstream: [json5 2.2.3](https://github.com/json5/json5) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
