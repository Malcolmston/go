# ajv

JSON Schema validation for core draft-07 constraints.

A deliberate, scoped, independently implemented Go API inspired by the documented ajv functionality. This is not a drop-in or complete upstream port.

## Install

```sh
go get github.com/malcolmston/ajv@v0.1.0
```

## Example

Run [example/main.go](example/main.go) with `go run ./example`.

## Scope

Compile and Validate support boolean schemas, types, equality, object/array constraints, numeric and string rules, and logical composition.

## Upstream parity

Upstream: [ajv 8.21.0](https://github.com/ajv-validator/ajv) (MIT). The npm dependency is used only as an independent oracle during parity verification; library runtime dependencies are standard Go.

```sh
go test -race ./...
go vet ./...
cd parity && npm ci --ignore-scripts && npm run parity
```

[Coverage](parity/COVERAGE.md) | [Live report](parity/parity.json) | [Documented differences](API-DEVIATIONS.md)

Passing recorded cases demonstrate only the tested surface, not whole-library equivalence.
