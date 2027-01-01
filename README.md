# camelcase

Convert identifier words into camel case or Pascal case.

A deliberate, scoped, independently implemented Go API inspired by the documented camelcase functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/camelcase@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Split common whitespace, underscore, hyphen and period separators, detect lower-to-upper boundaries and acronym-to-word transitions, support PascalCase and preserving uppercase acronyms, with Unicode simple-case mapping.

## Upstream parity

Upstream: [camelcase 10.0.1](https://github.com/sindresorhus/camelcase) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
