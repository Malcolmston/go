package networkx

import (
	"errors"
	"fmt"
	"reflect"
	"testing"
)

func TestGraphMutationAndSnapshots(t *testing.T) {
	var g Graph
	g.AddEdgesFrom([][2]string{{"a", "b"}, {"b", "c"}, {"b", "a"}, {"b", "b"}})
	if g.NumberOfNodes() != 3 || g.NumberOfEdges() != 3 {
		t.Fatalf("unexpected graph %v %v", g.Nodes(), g.Edges())
	}
	d, err := g.Degree("b")
	if err != nil || d != 4 {
		t.Fatalf("degree %v %v", d, err)
	}
	n, _ := g.Neighbors("b")
	n[0] = "changed"
	nodes := g.Nodes()
	nodes[0] = "changed"
	if g.HasNode("changed") || g.HasEdge("b", "changed") {
		t.Fatal("snapshot mutated graph")
	}
	if err = g.RemoveNode("b"); err != nil {
		t.Fatal(err)
	}
	if g.NumberOfEdges() != 0 || g.NumberOfNodes() != 2 {
		t.Fatal("incident edges were not removed")
	}
	if err = g.RemoveNode("missing"); err == nil {
		t.Fatal("expected absent-node error")
	}
}
func TestDirectedReachability(t *testing.T) {
	g := NewDiGraph()
	g.AddEdgesFrom([][2]string{{"a", "b"}, {"b", "c"}})
	path, err := ShortestPath(g, "a", "c")
	if err != nil || !reflect.DeepEqual(path, []string{"a", "b", "c"}) {
		t.Fatalf("%v %v", path, err)
	}
	ok, err := HasPath(g, "c", "a")
	if err != nil || ok {
		t.Fatal("reverse path should not exist")
	}
	_, err = ConnectedComponents(g)
	var e *Error
	if !errors.As(err, &e) || e.Code != "NetworkXNotImplemented" {
		t.Fatalf("wrong exception %v", err)
	}
}
func TestDistancesAndComponents(t *testing.T) {
	g := NewGraph()
	g.AddEdgesFrom([][2]string{{"b", "c"}, {"b", "a"}, {"x", "y"}})
	g.AddNode("z")
	d, err := SingleSourceShortestPathLength(g, "a")
	if err != nil || !reflect.DeepEqual(d, map[string]int{"a": 0, "b": 1, "c": 2}) {
		t.Fatalf("%v %v", d, err)
	}
	c, err := ConnectedComponents(g)
	if err != nil || !reflect.DeepEqual(c, [][]string{{"a", "b", "c"}, {"x", "y"}, {"z"}}) {
		t.Fatalf("%v %v", c, err)
	}
}
func ExampleShortestPath() {
	g := NewGraph()
	g.AddEdgesFrom([][2]string{{"a", "b"}, {"b", "c"}})
	path, _ := ShortestPath(g, "a", "c")
	fmt.Println(path)
	// Output: [a b c]
}
func BenchmarkShortestPath(b *testing.B) {
	g := NewGraph()
	for i := 0; i < 500; i++ {
		g.AddEdge(fmt.Sprint(i), fmt.Sprint(i+1))
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := ShortestPath(g, "0", "500"); err != nil {
			b.Fatal(err)
		}
	}
}
