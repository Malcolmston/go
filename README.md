# Turf.js for Go (scoped initial port)

Install: `go get github.com/malcolmston/turf@v0.1.0`.

A pure-Go, independent subset of [Turf.js](https://turfjs.org/) for great-circle distances, compass bearings, GeoJSON constructors and planar point-in-polygon tests.

## Quickstart

```go
package main

import (
    "fmt"
    "log"
    "github.com/malcolmston/turf"
)
func main() {
    a := turf.Position{0, 0}
    b := turf.Position{1, 0}
    km, err := turf.Distance(a, b, "kilometers")
    if err != nil { log.Fatal(err) }
    fmt.Println(km)
    polygon := turf.PolygonCoordinates{{{0,0},{4,0},{4,4},{0,4},{0,0}}}
    inside, err := turf.BooleanPointInPolygon(turf.Position{2,2}, polygon, false)
    if err != nil { log.Fatal(err) }
    fmt.Println(inside)
}
```

Coordinates are longitude, latitude in degrees, with optional altitude ignored by measurement functions. Distance uses a spherical Earth and supports Turf unit names, including kilometers, meters, miles, nauticalmiles, degrees and radians. Bearing optionally returns the final rather than initial true-north compass bearing. NewPoint/NewPolygon/NewMultiPolygon construct typed JSON-marshalable GeoJSON features. BooleanPointInPolygon and BooleanPointInMultiPolygon account for holes and optionally exclude boundaries.

## Tests and parity

Go 1.24.7+, Node.js and Python 3 for the development oracle/harness. The Go module itself has zero external dependencies.

```sh
GOWORK=off go test -race -cover ./...
GOWORK=off go vet ./...
(cd parity && npm ci --ignore-scripts)
GOWORK=off python parity/run.py
```

The harness checks the same inputs against @turf/turf 7.5.1 (npm lockfile supplied), with relative tolerance 1e-9 and absolute tolerance 1e-10 for numeric results. Failure classes, rather than error text, are compared. The initial [parity report](parity/parity.json) contains 78 cases: 77 matched, 0 unexplained mismatches and 1 documented deviation.

This represents the tested subset only. See [API deviations](API-DEVIATIONS.md) and [coverage](parity/COVERAGE.md).
