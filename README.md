# dayjs

UTC calendar and date-time utilities in Go.

A deliberate, scoped, independently implemented Go API inspired by the documented dayjs functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/dayjs@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

ISO date/time parsing to UTC, epoch milliseconds, immutable integral calendar and time additions/subtractions, UTC start/end boundaries, fixed-duration differences, basic pattern formatting and comparisons.

## Upstream parity

Upstream: [dayjs 1.11.23](https://github.com/iamkun/dayjs) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
