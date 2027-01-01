# mathjs

Selected scalar, vector and matrix mathematics. Independent Go implementation of a scoped subset of [mathjs](https://github.com/josdejong/mathjs), compared against the published upstream release 15.3.0.

```sh
go get github.com/malcolmston/mathjs@v0.1.0
go run ./examples
```

## API

- Finite scalar Add, Subtract, Multiply, Divide, Pow, Mod, Sqrt, Round; integer GCD, LCM, Factorial and Combinations.
- Vector Sum, Mean, Dot, Cross and Euclidean Norm; matrix Transpose, MatrixAdd, MatrixMultiply, Determinant.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
