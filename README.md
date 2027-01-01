# mustache

Render logic-less templates with variables, escaped and raw values, and sections.

A deliberate, scoped, independently implemented Go API inspired by the documented mustache functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/mustache@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Default curly tags, dotted lookups over JSON-like maps, escaped and unescaped variables, comments, lists, truthy sections, inverted sections, nested context fallback and standalone section/comment lines.

## Upstream parity

Upstream: [mustache 4.2.0](https://github.com/janl/mustache.js) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
