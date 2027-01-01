# ejs

Render EJS-style escaped and raw interpolation without executing JavaScript.

A deliberate, scoped, independently implemented Go API inspired by the documented ejs functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/ejs@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Escaped <%= path %> and raw <%- path %> interpolation, dotted JSON-like map paths, comments, literal delimiters, closing whitespace controls, and EJS escapeXML.

## Upstream parity

Upstream: [ejs 7.0.2](https://github.com/mde/ejs) (Apache-2.0). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
