# bigjs

Immutable finite decimal arithmetic and rounding. Independent Go implementation of a scoped subset of [big.js](https://github.com/MikeMcl/big.js), compared against the published upstream release 7.0.1.

```sh
go get goported.com/bigjs@v0.2.0
go run ./examples
```

## API

- `New(string)`, immutable exact `Plus`, `Minus`, `Times`, `Cmp`, `Equal`, `Abs`, `Neg`, `Modulo`, bounded integer `Pow`.
- Explicit `Div`, `Round`, `ToFixed` with Down, HalfUp, HalfEven, Up rounding. Scientific notation text.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
