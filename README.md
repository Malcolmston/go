# filesize

Compact file-size formatting. Independent Go implementation of a scoped subset of [filesize](https://github.com/avoidwork/filesize.js), compared against the published upstream release 11.0.45.

```sh
go get github.com/malcolmston/filesize@v0.1.0
go run ./examples
```

## API

- `Format(value float64, Options) (string,error)`: SI/IEC byte or bit quantities with decimal-place precision and a custom spacer.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
