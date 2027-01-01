# liquidjs

Render a restricted, data-only Liquid template subset.

A deliberate, scoped, independently implemented Go API inspired by the documented liquidjs functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/liquidjs@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Liquid-style unescaped values, simple path lookup, if/unless and array for blocks, comments and basic string/array filters.

## Upstream parity

Upstream: [liquidjs 10.31.2](https://github.com/harttle/liquidjs) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
