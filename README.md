# toml

Install: `go get github.com/malcolmston/toml@v0.1.0`.

A bounded dependency-free Go TOML 1.0 parser inspired by Python's tomllib.

```go
cfg, err := toml.Parse("title = \"Example\"\n[server]\nport = 8080")
if err != nil {
    return err
}
fmt.Println(cfg["server"])
```

Module path: `github.com/malcolmston/toml`.

## Supported surface

- UTF-8 strings (basic/literal), signed 64-bit integers, finite floats and booleans.
- Single-line arrays, inline tables, quoted and dotted keys, named nested tables.
- Structured line-numbered parse errors, document and nesting limits.
- No runtime dependencies.

## Checks

```sh
GOWORK=off go test -race ./...
GOWORK=off go vet ./...
GOWORK=off python parity/run.py  # pinned Python 3.12.16
```

Raw output parity compares values and success status against Python tomllib, not the entire specification. See [API-DEVIATIONS.md](API-DEVIATIONS.md).
