# scikit-learn for Go (scoped initial port)

Install: `go get github.com/malcolmston/sklearn@v0.1.0`.

A standalone, standard-library-first package inspired by [scikit-learn](https://scikit-learn.org/). It implements dense, finite-data StandardScaler and one-numeric-feature ordinary least squares LinearRegression. This is an independent implementation.

## Quickstart

```go
package main

import (
    "fmt"
    "log"
    "github.com/malcolmston/sklearn"
)
func main() {
    scaler := sklearn.NewStandardScaler(true, true)
    standardized, err := scaler.FitTransform([][]float64{{1, 5}, {2, 5}, {3, 5}})
    if err != nil { log.Fatal(err) }
    fmt.Println(standardized)
    model := sklearn.NewLinearRegression(true)
    if err := model.Fit([]float64{1, 2, 3}, []float64{3, 5, 7}); err != nil { log.Fatal(err) }
    predictions, err := model.Predict([]float64{4, 5})
    if err != nil { log.Fatal(err) }
    fmt.Println(predictions)
}
```

StandardScaler learns per-feature mean, population variance and scale; centering and scaling may be enabled independently. Transform/InverseTransform allocate result matrices without mutating input. LinearRegression fits an optional intercept, predicts scalar targets, and exposes coefficients and R².

## Tests and parity

Go 1.24.7+, Python 3.11+ for the oracle. As with upstream estimators, do not fit and transform the same estimator concurrently.

```sh
GOWORK=off go test -race -cover ./...
GOWORK=off go vet ./...
python -m venv parity/.venv
parity/.venv/bin/python -m pip install -r parity/requirements.txt
GOWORK=off parity/.venv/bin/python parity/run.py
```

The runner compares the same cases to scikit-learn 1.8.0, pins its numerical dependencies and regenerates [parity/parity.json](parity/parity.json). Numeric equality uses absolute tolerance 1e-10 and relative tolerance 1e-9. Failure classes, not individual exception text, are compared. The initial measured corpus contains 48 cases: 47 matches, no unexplained mismatches, and one documented deviation.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) and [parity/COVERAGE.md](parity/COVERAGE.md) for limitations. These tests do not establish full scikit-learn support.
