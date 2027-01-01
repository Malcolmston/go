# nunjucks

Render a restricted, data-only Nunjucks template subset.

A deliberate, scoped, independently implemented Go API inspired by the documented nunjucks functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/nunjucks@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Nunjucks-style default HTML autoescape (optional override), simple data lookup, if/else/not and array for blocks, comments and selected filters.

## Upstream parity

Upstream: [nunjucks 3.2.5](https://github.com/mozilla/nunjucks) (BSD-2-Clause). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
