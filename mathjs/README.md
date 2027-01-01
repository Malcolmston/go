# mathjs

Selected scalar, vector and matrix mathematics. Independent Go implementation of a scoped subset of [mathjs](https://github.com/josdejong/mathjs), compared against the published upstream release 15.3.0.

```sh
go get goported.com/mathjs@v0.2.0
go run ./examples
```

## API

- Finite scalar Add, Subtract, Multiply, Divide, Pow, Mod, Sqrt, Round; integer GCD, LCM, Factorial and Combinations.
- Vector Sum, Mean, Dot, Cross and Euclidean Norm; matrix Transpose, MatrixAdd, MatrixMultiply, Determinant.

- Additional finite scalar Abs, Sign, Ceil, Floor, Fix, Sin, Cos, Tan, Exp, Log, Log10, Cbrt, Asin, Acos and Atan; vector Min, Max, Median, Prod, Variance and Std (sample normalization).

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
