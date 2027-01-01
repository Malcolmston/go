package main

import (
	"fmt"
	"github.com/malcolmston/liquidjs"
)

func main() {
	s, e := liquidjs.Render("Hello {{ name }}!", map[string]any{"name": "Go"})
	if e != nil {
		panic(e)
	}
	fmt.Println(s)
}
