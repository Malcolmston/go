# he

Encode, decode and escape HTML entities in plain-text contexts.

A deliberate, scoped, independently implemented Go API inspired by the documented he functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/he@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Numeric hexadecimal or decimal entity encoding, optional encoding of all characters, optional unescaped HTML-special symbols, HTML5 text-context decoding via Go html.UnescapeString, and he-style HTML escaping of the six unsafe symbols.

## Upstream parity

Upstream: [he 2.0.0](https://github.com/mathiasbynens/he) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
