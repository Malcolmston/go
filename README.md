# papaparse

Parse and serialize CSV rows with a small, explicit dialect API.

A deliberate, scoped, independently implemented Go API inspired by the documented papaparse functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/papaparse@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

CSV row parsing and writing with explicit ASCII delimiter; LF, CRLF or CR record separators; embedded quoted newlines; doubled quote escaping; BOM stripping; skip-empty-lines option; configurable output line endings.

## Upstream parity

Upstream: [papaparse 5.7.2](https://github.com/mholt/PapaParse) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
