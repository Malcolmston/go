# prettybytes

Human-readable byte and bit quantities. Independent Go implementation of a scoped subset of [pretty-bytes](https://github.com/sindresorhus/pretty-bytes), compared against the published upstream release 7.2.0.

```sh
go get github.com/malcolmston/prettybytes@v0.1.0
go run ./examples
```

## API

- `Format(value float64, Options) (string,error)`: three-significant-digit SI/IEC sizes, signed values, and bit units.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
