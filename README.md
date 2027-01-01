# validator

Validate common string formats and predicates without coercing values.

A deliberate, scoped, independently implemented Go API inspired by the documented validator functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/validator@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

ASCII-default character validators, email addresses in the ASCII dot-atom form, UUIDs (including nil and max), IPv4/IPv6, signed decimal integers/numbers, hex color strings, JSON objects/arrays, base64, booleans, length and string comparisons.

## Upstream parity

Upstream: [validator 13.15.35](https://github.com/validatorjs/validator.js) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
