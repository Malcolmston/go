# humanize-duration

English natural-language durations. Independent Go implementation of a scoped subset of [humanize-duration](https://github.com/EvanHahn/HumanizeDuration.js), compared against the published upstream release 3.36.1.

```sh
go get github.com/malcolmston/humanize-duration@v0.1.0
go run ./examples
```

## API

- `Humanize(milliseconds float64, Options) (string,error)`: English durations, descending unit choices, optional rounding, largest-unit count, and custom delimiter.

## Live parity

```sh
go build ./...
go vet ./...
go test -race ./...
cd parity && npm ci --ignore-scripts --no-audit --no-fund && npm run parity
```

The [case corpus](parity/cases.json) is executed by both the pinned real npm package and the Go parity command; numeric comparisons use a tolerance of 1e-10 relative or absolute. [Results](parity/parity.json) are not a claim of complete upstream coverage. See [coverage](parity/COVERAGE.md) and [known limitations](API-DEVIATIONS.md).
