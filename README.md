# NetworkX for Go

Install: `go get github.com/malcolmston/networkx@v0.1.0`.

A standard-library-only implementation of a bounded subset of
[NetworkX](https://networkx.org/): insertion-ordered graph data structures,
unweighted paths, reachability and undirected connected components.

## Quick start

```go
package main
import (
    "fmt"
    "github.com/malcolmston/networkx"
)

func main() {
    g := networkx.NewGraph()
    g.AddEdgesFrom([][2]string{{"a","b"},{"b","c"}})
    path, err := networkx.ShortestPath(g, "a", "c")
    if err != nil { panic(err) }
    fmt.Println(path) // [a b c]
    components, _ := networkx.ConnectedComponents(g)
    fmt.Println(components) // [[a b c]]
}
```

`NewGraph()` and `NewDiGraph()` create simple undirected and directed graphs.
A zero-value `Graph` is also an empty undirected graph. Nodes are strings.
Graph methods add, remove, inspect and count nodes and edges; `Neighbors` and
`Degree` expose local topology (outgoing neighbors for directed graphs).
Graph snapshots do not expose internal mutable slices.

`ShortestPath`, `ShortestPathLength`, `SingleSourceShortestPathLength`,
`HasPath`, `ConnectedComponents`, `NumberConnectedComponents` and
`IsConnected` implement unweighted graph algorithms. Errors carry the
corresponding upstream exception class in `*networkx.Error.Code`.

## Test and measure upstream behavior

```sh
GOWORK=off go test -race ./...
GOWORK=off go vet ./...
python3 -m pip install -r parity/requirements.txt
PARITY_LIVE=1 PARITY_REPORT=1 GOWORK=off go test -run TestParityLive -count=1 -v
```

The live runner compares the same 49 cases with NetworkX 3.4.2, reporting
49 matches in the committed [parity report](parity/parity.json). Tests can
also run offline against [recorded upstream observations](parity/upstream.json).
These results cover only the declared surface, not all NetworkX APIs.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) and [coverage](parity/COVERAGE.md)
for limitations. Independent MIT-licensed project; not affiliated with NetworkX.
