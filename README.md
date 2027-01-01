# quicklru

Scoped, independent Go port of [`quick-lru@8.0.0`](https://www.npmjs.com/package/quick-lru).

## Install

```sh
go get github.com/malcolmston/quicklru@v0.1.0
```

## Features

Generic two-generation cache supporting set, get, peek, has, delete, clear, and logical size.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

TTL, resize, eviction callbacks, and iteration APIs are not implemented. Size reflects the bounded logical count while a prior generation may temporarily retain entries. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
