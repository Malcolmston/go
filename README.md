# minimatch

Scoped, independent Go port of [`minimatch@11.0.33`](https://www.npmjs.com/package/minimatch).

## Install

```sh
go get github.com/malcolmston/minimatch@v0.1.0
```

## Features

Slash-separated glob matching with *, ?, character classes, globstar, bounded brace alternatives, dot/nocase/base options, and leading negation.

## Runnable example

See [example/main.go](example/main.go). Run `go run ./example`.

## Compatibility

No extglob, numeric brace ranges, Windows-specific paths, or complex Bash escape semantics. Limits protect against enormous patterns and expansion. This is a bounded initial port, not full upstream API or behavioral equivalence.

Live upstream cases and reports are in [parity/](parity/). To rerun:

```sh
go test -race ./...
cd parity && npm ci --ignore-scripts && npm run parity -- --check
```
