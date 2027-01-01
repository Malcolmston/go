# dotenv

Read dotenv-style environment files without mutating process state.

A deliberate, scoped, independently implemented Go API inspired by the documented dotenv functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/dotenv@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Parse strings, bytes and readers; support export directives, comments, equals/colon assignments, quoted and multiline values, empty values, CRLF, and duplicate keys.

## Upstream parity

Upstream: [dotenv 18.0.10](https://github.com/motdotla/dotenv) (BSD-2-Clause). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
