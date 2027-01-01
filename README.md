# simple-statistics

Finite-sample descriptive statistics and regression. Independent Go implementation of a scoped subset of [simple-statistics](https://github.com/simple-statistics/simple-statistics), compared against the published upstream release 8.0.1.

```sh
go get github.com/malcolmston/simple-statistics@v0.1.0
go run ./examples
```

## API

- Descriptive statistics: Sum, Product, Mean, Min, Max, Median, Quantile, population and sample variance and standard deviation, mean/median absolute deviation.
- Positive means (harmonic/geometric), RMS, sample covariance/correlation, and linear regression.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
