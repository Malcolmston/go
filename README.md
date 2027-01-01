# mitt

Scoped, independent Go port of [`mitt@3.0.1`](https://www.npmjs.com/package/mitt).

## Install

```sh
go get github.com/malcolmston/mitt@v0.1.0
```

## Features

Typed-by-Go synchronous event bus with string events, wildcard callbacks, subscription removal and ordered callback dispatch.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

Go listener tokens replace handler identity; symbols and direct mutation of the underlying JS Map are not exposed. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
