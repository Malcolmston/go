# querystring

Parse and encode URL query values with repeated keys.

A deliberate, scoped, independently implemented Go API inspired by the documented query-string functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/querystring@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Parse and stringify default repeated-key form or bracket-array form. Support UTF-8 percent-encoding, plus-as-space decoding, empty or bare keys, scalar and array values, sorted serialization, and optional omission of null/empty strings.

## Upstream parity

Upstream: [query-string 10.0.1](https://github.com/sindresorhus/query-string) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
