package networkx

import (
	"encoding/json"
	"fmt"
	"os/exec"
)

const libraryName = "networkx"
const upstreamName = "networkx@3.4.2"
const upstreamEcosystem = "python"

func oracleCommand() *exec.Cmd { return exec.Command("python3", "parity/oracle.py") }
func executeCase(c parityCase) (any, error) {
	var d struct {
		Directed bool
		Nodes    []string
		Edges    [][2]string
		Args     []string
	}
	if err := json.Unmarshal(c.Input, &d); err != nil {
		return nil, err
	}
	g := NewGraph()
	if d.Directed {
		g = NewDiGraph()
	}
	g.AddNodesFrom(d.Nodes)
	g.AddEdgesFrom(d.Edges)
	a := d.Args
	switch c.Fn {
	case "nodes":
		return g.Nodes(), nil
	case "edges":
		return g.Edges(), nil
	case "number_of_nodes":
		return g.NumberOfNodes(), nil
	case "number_of_edges":
		return g.NumberOfEdges(), nil
	case "has_node":
		return g.HasNode(a[0]), nil
	case "has_edge":
		return g.HasEdge(a[0], a[1]), nil
	case "neighbors":
		return g.Neighbors(a[0])
	case "degree":
		return g.Degree(a[0])
	case "remove_node":
		err := g.RemoveNode(a[0])
		return g.Edges(), err
	case "remove_edge":
		err := g.RemoveEdge(a[0], a[1])
		return g.Edges(), err
	case "shortest_path":
		return ShortestPath(g, a[0], a[1])
	case "shortest_path_length":
		return ShortestPathLength(g, a[0], a[1])
	case "single_source_shortest_path_length":
		return SingleSourceShortestPathLength(g, a[0])
	case "has_path":
		return HasPath(g, a[0], a[1])
	case "connected_components":
		return ConnectedComponents(g)
	case "number_connected_components":
		return NumberConnectedComponents(g)
	case "is_connected":
		return IsConnected(g)
	}
	return nil, fmt.Errorf("unknown fixture function %q", c.Fn)
}
func parityError(err error) string {
	if e, ok := err.(*Error); ok {
		return e.Code
	}
	return err.Error()
}
