# color

RGB/HSL color transformation and mixing. Independent Go implementation of a scoped subset of [color](https://github.com/Qix-/color), compared against the published upstream release 5.0.3.

```sh
go get github.com/malcolmston/color@v0.1.0
go run ./examples
```

## API

- Hex parsing and RGB/HSL construction, channels, alpha, hex, luminance, contrast.
- Lighten, Darken, Saturate, Desaturate, Rotate, Negate and alpha-weighted Mix.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
