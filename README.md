# csstree

Scoped CSS stylesheet parsing and compact generation. Independent Go implementation of a scoped subset of [css-tree](https://github.com/csstree/csstree), compared against the published upstream release 3.2.1.

```sh
go get github.com/malcolmston/csstree@v0.1.0
go run ./examples
```

## API

- Parse and Generate basic CSS qualified rules and declarations, with normalized selectors and values.
- ParseDeclarations and GenerateDeclarations for standalone declaration lists.
- Structured Rule and Declaration types including !important.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
