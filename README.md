# fractionjs

Exact rational fractions. Independent Go implementation of a scoped subset of [fraction.js](https://github.com/rawify/Fraction.js), compared against the published upstream release 5.3.4.

```sh
go get github.com/malcolmston/fractionjs@v0.1.0
go run ./examples
```

## API

- `New(string)` and `From(n,d)`: exact rational construction.
- Immutable `Add`, `Sub`, `Mul`, `Div`, `Inverse`, `Pow` (integer exponent), `Abs`, `Neg`, `Cmp`, `Equals`, `ToFraction`, `Float64`.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
