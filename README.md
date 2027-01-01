# glob

Scoped, independent Go port of [`glob@15.0.21`](https://www.npmjs.com/package/glob).

## Install

```sh
go get github.com/malcolmston/glob@v0.1.0
```

## Features

Walk a Go fs.FS or local directory and return sorted paths matching common glob patterns, with dot-file and files-only options.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

No symlink following, absolute patterns, traversal outside root, special Windows path handling or streaming. Uses standalone minimatch for the supported glob syntax. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
