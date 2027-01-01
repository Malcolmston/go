# micromatch

Scoped, independent Go port of [`micromatch@4.0.8`](https://www.npmjs.com/package/micromatch).

## Install

```sh
go get github.com/malcolmston/micromatch@v0.1.0
```

## Features

Match lists against positive and negative glob patterns, test individual strings, all/some matching, and options for dot and case handling.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

Implements the common glob subset through the separately published minimatch port; complex extglobs, capture groups, regex conversion, ignore options and arbitrary Bash behavior are not implemented. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
