# icaljs

Structured parsing of iCalendar text and event metadata in Go.

A deliberate, scoped, independently implemented Go API inspired by the documented ical.js functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/icaljs@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Parse folded content lines, parameters and nested components; inspect properties and text lists; extract VEVENT identity, summary, description, location, start/end values, categories and TZID.

## Upstream parity

Upstream: [ical.js 2.2.1](https://github.com/kewisch/ical.js) (MPL-2.0). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
