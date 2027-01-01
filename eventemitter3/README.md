# eventemitter3

Scoped, independent Go port of [`eventemitter3@5.0.4`](https://www.npmjs.com/package/eventemitter3).

## Install

```sh
go get goported.com/eventemitter3@v0.2.0
```

## Features

Synchronous string-named events, listener order, once listeners, subscription removal, listener counts, event names, and remove-all.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

JavaScript this/context binding, symbol events and dynamic listener function identity are not supported; Go subscription IDs replace function identity. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
