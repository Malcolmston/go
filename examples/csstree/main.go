package main

import (
	"fmt"
	"github.com/malcolmston/csstree"
)

func main() {
	r, e := csstree.Parse("h1 { color: red; font-size: 24px; }")
	if e != nil {
		panic(e)
	}
	fmt.Println(csstree.Generate(r))
}
