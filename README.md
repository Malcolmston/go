# uuid

Scoped, independent Go port of [`uuid@14.0.3`](https://www.npmjs.com/package/uuid).

## Install

```sh
go get github.com/malcolmston/uuid@v0.1.0
```

## Features

Canonical parsing, validation, version inspection, UUID v3/v5 namespaced hashes, secure v4 generation and deterministic construction from 16 random bytes.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

Time-based v1/v6/v7 generation and buffer-offset overloads are not implemented. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
