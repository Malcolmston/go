# plimit

Scoped, independent Go port of [`p-limit@7.3.3`](https://www.npmjs.com/package/p-limit).

## Install

```sh
go get github.com/malcolmston/plimit@v0.1.0
```

## Features

FIFO-admitted asynchronous task limiter with bounded active tasks, pending/active counters and once-only result delivery.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

Go functions and result channels replace JavaScript promises. Dynamic concurrency setter, map convenience API, queue clearing, and AbortSignal semantics are not included. Exact timing and task scheduling order are not claimed. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
