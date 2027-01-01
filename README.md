# SciPy for Go (scoped initial port)

Install: `go get github.com/malcolmston/scipy@v0.1.0`.

A standard-library-only numerical package inspired by the [SciPy](https://docs.scipy.org/doc/scipy/) statistical, special-function and integration APIs. Independent implementation; no affiliation with the upstream project.

## Quickstart

```go
package main

import (
    "fmt"
    "log"
    "github.com/malcolmston/scipy"
)
func main() {
    n := scipy.Normal{Loc: 0, Scale: 1}
    probability, err := n.CDF(1.96)
    if err != nil { log.Fatal(err) }
    fmt.Println(probability)
    area, err := scipy.Trapezoid([]float64{0, 1, 4}, nil, 1)
    if err != nil { log.Fatal(err) }
    fmt.Println(area)
}
```

Normal PDF/CDF/SF accept explicit location and positive scale, Erf/Erfc provide scalar error functions, ZScore computes one-dimensional population or degrees-of-freedom corrected standardized values, and Trapezoid/CumulativeTrapezoid integrate samples in input order. Integration uses the supplied spacing if x is nil, otherwise the explicit x coordinates. CumulativeTrapezoid can prepend a zero.

## Tests and parity

Go 1.24.7+, Python 3.11+ for the development-time oracle. No external Go dependencies.

```sh
GOWORK=off go test -race -cover ./...
GOWORK=off go vet ./...
python -m venv parity/.venv
parity/.venv/bin/python -m pip install -r parity/requirements.txt
GOWORK=off parity/.venv/bin/python parity/run.py
```

The runner compares identical inputs against SciPy 1.17.0 with NumPy 2.3.5 and writes [parity/parity.json](parity/parity.json) and per-case results. Numeric comparison uses absolute tolerance 1e-10 and relative tolerance 1e-9. Both-failed cases compare success/failure class, not error strings. The initial run had 81 cases: 75 matched, 0 unexplained mismatches, 6 documented deviations. This is scoped test parity, not full SciPy feature coverage.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) and [parity/COVERAGE.md](parity/COVERAGE.md).
