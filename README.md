# zod

A standard-library-only Go implementation of a **scoped** subset of Zod v4's runtime validation API. The port uses Go errors, immutable schema builders, JSON-compatible values and structured error paths. It is an independent implementation, not affiliated with Zod.

Install the initial standalone module: `go get github.com/malcolmston/zod@v0.1.0`.

```go
package main

import (
    "fmt"
    "github.com/malcolmston/zod"
)

func main() {
    user := zod.Object(zod.Shape{
        "name": zod.String().Min(1),
        "email": zod.String().Email(),
        "age": zod.Number().Int().Min(18).Optional(),
        "role": zod.String().Default("user"),
    }).Strict()

    result := user.SafeParse(map[string]any{
        "name": "Ada", "email": "ada@example.org",
    })
    if result.Success {
        fmt.Println(result.Data)
    } else {
        fmt.Println(result.Error.Issues)
    }
}
```

## Initial supported surface

- Constructors: String, Number, Boolean, Any, Unknown, Null, Literal, Enum, Array, Object, Union.
- Optional, Nullable, Nullish, Default; object Strict, Strip, Passthrough, Partial, Extend.
- Limits, integer/range checks, RE2 regular expressions, email validation, string normalization, custom refinements and transformations.
- Parse and SafeParse; error codes and nested property/index paths.
- Go module with no non-stdlib runtime dependency. npm is used only by the parity harness.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) for incomplete or intentionally different behavior.

## Run checks

```sh
GOWORK=off go test -race ./...
GOWORK=off go vet ./...
npm ci --ignore-scripts
GOWORK=off RUN_UPSTREAM_PARITY=1 go test -run TestUpstreamParity -count=1
```

The upstream harness installs the pinned **zod@4.6.7** package, runs both implementations on the exact same cases, compares parsed outputs and normalized issue codes/paths (and strict-object unknown keys), and writes [parity.json](parity.json). This is an initial scoped suite, not a full API conformance claim. Error wording, stack traces, and ancillary issue metadata are not scored.


## Go collection

This library is part of [Malcolmston/go](https://github.com/Malcolmston/go). The standalone import path supersedes the initial aggregator-only module path. The initial test corpus is scoped, not full upstream conformance.
