# turndown

Convert common HTML structures into readable Markdown.

A deliberate, scoped, independently implemented Go API inspired by the documented turndown functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/turndown@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

HTML5 fragment parsing, paragraphs and containers, ATX/setext headings, emphasis, bold, inline and block code, fenced code, images, inline links, line breaks, ordered/unordered lists, blockquotes and Markdown escaping. Configurable heading, bullet, code and delimiter styles.

## Upstream parity

Upstream: [turndown 7.2.5](https://github.com/mixmark-io/turndown) (MIT). The npm dependency is used only as an independent oracle during parity verification; the Go runtime uses golang.org/x/net/html for HTML5 parsing.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
