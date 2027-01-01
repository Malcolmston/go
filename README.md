# JSONata for Go

Install: `go get github.com/malcolmston/jsonata@v0.1.0`.

A standard-library-only evaluator implementing a bounded subset of
[JSONata](https://docs.jsonata.org/), intended for local JSON transformations.
It supports property paths, numeric indexing, projections, selected aggregate
and string functions, and basic scalar operators.

## Quick start

```go
package main

import (
    "encoding/json"
    "fmt"
    "github.com/malcolmston/jsonata"
)

func main() {
    expression, err := jsonata.Compile("items.name")
    if err != nil { panic(err) }
    value, err := expression.Evaluate(map[string]any{
        "items": []map[string]any{{"name":"a"}, {"name":"b"}},
    })
    if err != nil { panic(err) }
    data, _ := json.Marshal(value.Value)
    fmt.Println(string(data)) // ["a","b"]
}
```

Examples:

- `items.name` — map an object property over an array.
- `items[0].name` — numeric indexing.
- `items.{"label": name, "price": cost}` — object projection.
- `{"total": $sum(items.cost), "count": $count(items)}` — aggregation.
- `$uppercase(user.name)`, `$join(items.name, ",")` — string transformations.

`Compile` returns an immutable, reusable expression. `Evaluate(expression,
data)` combines compile and evaluate. Results distinguish undefined
(`Defined=false`) from JSON null (`Defined=true, Value=nil`).
Evaluation normalizes inputs as JSON and does not mutate the caller's data.

## Testing and live parity

```sh
GOWORK=off go test -race ./...
GOWORK=off go vet ./...
(cd parity && npm ci --ignore-scripts)
PARITY_LIVE=1 PARITY_REPORT=1 GOWORK=off go test -run TestParityLive -count=1 -v
```

The Node differential runner executes the real pinned jsonata@2.2.1 library.
The initial corpus compares 100 expressions and records all 100 as live
matches in [parity.json](parity/parity.json), without skipped cases.
The pure Go suite also compares against the recorded upstream observations.
This is a subset score, not full-language compatibility.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) and [coverage](parity/COVERAGE.md).
Independent MIT-licensed implementation; not affiliated with JSONata.
