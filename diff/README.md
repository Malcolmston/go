# diff

Compute grouped character- and line-level edit differences.

A deliberate, scoped, independently implemented Go API inspired by the documented diff functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get goported.com/diff@v0.2.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

DiffChars treats Unicode code points as character tokens. DiffLines retains record separators. Output groups contiguous unchanged, removed and added tokens, preserving counts and values, and reconstructs both original texts. Uses a bounded exact shortest insert/delete edit calculation.

## Upstream parity

Upstream: [diff 10.0.1](https://github.com/kpdecker/jsdiff) (BSD-3-Clause). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
