# fflate

Synchronous interoperable deflate, zlib, and gzip compression. Independent Go implementation of a scoped subset of [fflate](https://github.com/101arrowz/fflate), compared against the published upstream release 0.8.4.

```sh
go get github.com/malcolmston/fflate@v0.1.0
go run ./examples
```

## API

- Raw DEFLATE, zlib and gzip synchronous byte-array encoding/decoding (levels 0–9), plus auto wrapper detection.
- Deflate/Inflate, Zlib/Unzlib, Gzip/Gunzip, Compress/Decompress.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
