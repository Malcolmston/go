# decamelize

Convert camel-cased identifiers into separator-delimited words.

A deliberate, scoped, independently implemented Go API inspired by the documented decamelize functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/decamelize@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Detect lower-to-upper and digit-to-upper boundaries and acronym-to-word transitions. Support default underscore, custom separators (including empty), preserved uppercase acronyms, and Unicode simple-case folding.

## Upstream parity

Upstream: [decamelize 7.0.0](https://github.com/sindresorhus/decamelize) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
