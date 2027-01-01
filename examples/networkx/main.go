package main

import (
	"fmt"
	"github.com/malcolmston/networkx"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	g := networkx.NewGraph()
	g.AddEdgesFrom([][2]string{{"a", "b"}, {"b", "c"}})
	path, err := networkx.ShortestPath(g, "a", "c")
	check(err)
	fmt.Println(path)
}
