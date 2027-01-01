# cronparser

UTC cron expression parsing and schedule traversal.

A deliberate, scoped, independently implemented Go API inspired by the documented cron-parser functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/cronparser@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Numeric five/six-field expressions, wildcards, ranges, lists, steps, named days/months, calendar day equivalence and strict Next/Prev traversal.

## Upstream parity

Upstream: [cron-parser 5.12.1](https://github.com/harrisiirak/cron-parser) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
