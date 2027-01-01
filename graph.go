// Package networkx implements a string-labelled subset of NetworkX's graph API.
package networkx

import (
	"fmt"
	"sort"
)

// Error carries the corresponding NetworkX exception class.
type Error struct{ Code, Message string }

func (e *Error) Error() string { return e.Message }

// Graph is an insertion-ordered simple graph with no parallel edges. Use NewGraph
// or NewDiGraph. A zero-value Graph is an empty undirected graph.
type Graph struct {
	directed bool
	nodes    []string
	adj      map[string][]string
}

// NewGraph constructs an undirected graph.
func NewGraph() *Graph { return &Graph{adj: map[string][]string{}} }

// NewDiGraph constructs a directed graph.
func NewDiGraph() *Graph          { return &Graph{directed: true, adj: map[string][]string{}} }
func (g *Graph) IsDirected() bool { return g.directed }

func (g *Graph) ensure() {
	if g.adj == nil {
		g.adj = map[string][]string{}
	}
}

// AddNode inserts a node if absent.
func (g *Graph) AddNode(n string) {
	g.ensure()
	if _, ok := g.adj[n]; !ok {
		g.adj[n] = []string{}
		g.nodes = append(g.nodes, n)
	}
}

// AddNodesFrom inserts each node in the provided order.
func (g *Graph) AddNodesFrom(nodes []string) {
	for _, n := range nodes {
		g.AddNode(n)
	}
}

// HasNode reports whether n exists.
func (g *Graph) HasNode(n string) bool { _, ok := g.adj[n]; return ok }

// HasEdge reports whether the edge exists.
func (g *Graph) HasEdge(u, v string) bool {
	for _, n := range g.adj[u] {
		if n == v {
			return true
		}
	}
	return false
}

// AddEdge creates any missing endpoint and inserts the edge.
func (g *Graph) AddEdge(u, v string) {
	g.AddNode(u)
	g.AddNode(v)
	if g.HasEdge(u, v) {
		return
	}
	g.adj[u] = append(g.adj[u], v)
	if !g.directed && u != v {
		g.adj[v] = append(g.adj[v], u)
	}
}

// AddEdgesFrom inserts a sequence of edges.
func (g *Graph) AddEdgesFrom(edges [][2]string) {
	for _, e := range edges {
		g.AddEdge(e[0], e[1])
	}
}
func remove(values []string, item string) []string {
	for i, v := range values {
		if v == item {
			return append(values[:i], values[i+1:]...)
		}
	}
	return values
}

// RemoveEdge deletes a present edge; a missing edge returns a NetworkXError.
func (g *Graph) RemoveEdge(u, v string) error {
	if !g.HasEdge(u, v) {
		return &Error{"NetworkXError", fmt.Sprintf("edge %q-%q is not in the graph", u, v)}
	}
	g.adj[u] = remove(g.adj[u], v)
	if !g.directed && u != v {
		g.adj[v] = remove(g.adj[v], u)
	}
	return nil
}

// RemoveNode deletes a node and all incident edges.
func (g *Graph) RemoveNode(n string) error {
	if !g.HasNode(n) {
		return &Error{"NetworkXError", fmt.Sprintf("node %q is not in the graph", n)}
	}
	for v := range g.adj {
		g.adj[v] = remove(g.adj[v], n)
	}
	delete(g.adj, n)
	g.nodes = remove(g.nodes, n)
	return nil
}

// Nodes returns a snapshot of labels in insertion order.
func (g *Graph) Nodes() []string { return append([]string{}, g.nodes...) }

// Edges returns an insertion-ordered snapshot; undirected edges appear once.
func (g *Graph) Edges() [][2]string {
	edges := [][2]string{}
	seen := map[string]bool{}
	for _, u := range g.nodes {
		for _, v := range g.adj[u] {
			if g.directed || !seen[v] {
				edges = append(edges, [2]string{u, v})
			}
		}
		seen[u] = true
	}
	return edges
}
func (g *Graph) NumberOfNodes() int { return len(g.nodes) }
func (g *Graph) NumberOfEdges() int { return len(g.Edges()) }

// Neighbors returns the outgoing neighbors (or adjacent nodes for an undirected graph).
func (g *Graph) Neighbors(n string) ([]string, error) {
	if !g.HasNode(n) {
		return nil, &Error{"NetworkXError", fmt.Sprintf("node %q is not in the graph", n)}
	}
	return append([]string{}, g.adj[n]...), nil
}

// Degree counts incident edges; a self-loop counts twice.
func (g *Graph) Degree(n string) (int, error) {
	if !g.HasNode(n) {
		return 0, &Error{"NetworkXError", fmt.Sprintf("node %q is not in the graph", n)}
	}
	d := len(g.adj[n])
	if g.directed {
		for _, u := range g.nodes {
			if g.HasEdge(u, n) {
				d++
			}
		}
	} else if g.HasEdge(n, n) {
		d++
	}
	return d, nil
}

// ShortestPath returns one shortest unweighted path from source to target.
// On ties it prefers first discovery in BFS insertion order.
func ShortestPath(g *Graph, source, target string) ([]string, error) {
	if !g.HasNode(source) || !g.HasNode(target) {
		return nil, &Error{"NodeNotFound", "source or target is not in the graph"}
	}
	parents := map[string]string{}
	seen := map[string]bool{source: true}
	queue := []string{source}
	for i := 0; i < len(queue); i++ {
		u := queue[i]
		if u == target {
			path := []string{u}
			for u != source {
				u = parents[u]
				path = append(path, u)
			}
			for a, b := 0, len(path)-1; a < b; a, b = a+1, b-1 {
				path[a], path[b] = path[b], path[a]
			}
			return path, nil
		}
		for _, v := range g.adj[u] {
			if !seen[v] {
				seen[v] = true
				parents[v] = u
				queue = append(queue, v)
			}
		}
	}
	return nil, &Error{"NetworkXNoPath", "no path exists between the nodes"}
}

// ShortestPathLength returns the number of edges in a shortest path.
func ShortestPathLength(g *Graph, source, target string) (int, error) {
	p, err := ShortestPath(g, source, target)
	if err != nil {
		return 0, err
	}
	return len(p) - 1, nil
}

// SingleSourceShortestPathLength returns distances to all reachable nodes.
func SingleSourceShortestPathLength(g *Graph, source string) (map[string]int, error) {
	if !g.HasNode(source) {
		return nil, &Error{"NodeNotFound", "source is not in the graph"}
	}
	d := map[string]int{source: 0}
	queue := []string{source}
	for i := 0; i < len(queue); i++ {
		u := queue[i]
		for _, v := range g.adj[u] {
			if _, ok := d[v]; !ok {
				d[v] = d[u] + 1
				queue = append(queue, v)
			}
		}
	}
	return d, nil
}

// HasPath reports reachability. It returns a NodeNotFound error if either label is unknown.
func HasPath(g *Graph, source, target string) (bool, error) {
	_, err := ShortestPath(g, source, target)
	if err == nil {
		return true, nil
	}
	if e, ok := err.(*Error); ok && e.Code == "NetworkXNoPath" {
		return false, nil
	}
	return false, err
}

// ConnectedComponents returns undirected components, preserving component
// discovery order and sorting labels within each component.
func ConnectedComponents(g *Graph) ([][]string, error) {
	if g.directed {
		return nil, &Error{"NetworkXNotImplemented", "connected_components is only supported for undirected graphs"}
	}
	components := [][]string{}
	visited := map[string]bool{}
	for _, root := range g.nodes {
		if visited[root] {
			continue
		}
		visited[root] = true
		component := []string{root}
		for i := 0; i < len(component); i++ {
			for _, v := range g.adj[component[i]] {
				if !visited[v] {
					visited[v] = true
					component = append(component, v)
				}
			}
		}
		sort.Strings(component)
		components = append(components, component)
	}
	return components, nil
}

// NumberConnectedComponents counts the connected components of an undirected graph.
func NumberConnectedComponents(g *Graph) (int, error) {
	components, err := ConnectedComponents(g)
	return len(components), err
}

// IsConnected reports whether an undirected graph has exactly one component.
func IsConnected(g *Graph) (bool, error) {
	if g.directed {
		return false, &Error{"NetworkXNotImplemented", "is_connected is only supported for undirected graphs"}
	}
	if len(g.nodes) == 0 {
		return false, &Error{"NetworkXPointlessConcept", "connectivity is undefined for the empty graph"}
	}
	n, err := NumberConnectedComponents(g)
	return n == 1, err
}
