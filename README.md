# lrucache

Scoped, independent Go port of [`lru-cache@11.6.9`](https://www.npmjs.com/package/lru-cache).

## Install

```sh
go get github.com/malcolmston/lrucache@v0.1.0
```

## Features

Generic bounded cache with most-recently-used ordering, set/get/peek/has/delete/clear, and ordered keys and entries. Safe concurrent access.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

Size is entry-count only; TTL, weighted entries, disposal hooks, fetch methods and stale values are not implemented. Keys must be comparable. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
