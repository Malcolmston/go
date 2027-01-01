# nanoid

Scoped, independent Go port of [`nanoid@6.0.2`](https://www.npmjs.com/package/nanoid).

## Install

```sh
go get github.com/malcolmston/nanoid@v0.1.0
```

## Features

Cryptographically secure URL-safe IDs with configurable length and custom ASCII alphabets; explicit length limits and unbiased rejection sampling.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

ASCII alphabets of 1–255 bytes and sizes 0–4096 only. Random IDs are tested by length and alphabet membership, not identical values. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
