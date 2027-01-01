# jszip

In-memory ZIP archive interoperability. Independent Go implementation of a scoped subset of [jszip](https://github.com/Stuk/jszip), compared against the published upstream release 3.10.2.

```sh
go get github.com/malcolmston/jszip@v0.1.0
go run ./examples
```

## API

- Create and Load in-memory archives containing regular file and explicit directory entries.
- Store or Deflate compression.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
