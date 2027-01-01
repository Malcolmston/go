# chroma

RGB/HSL color, luminance, mixing and scales. Independent Go implementation of a scoped subset of [chroma-js](https://github.com/gka/chroma.js), compared against the published upstream release 3.3.2.

```sh
go get github.com/malcolmston/chroma@v0.1.0
go run ./examples
```

## API

- Hex parsing and RGB/HSL construction, channels, alpha, hex, luminance, contrast.
- RGB and lrgb mixing and piecewise linear color scales.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
