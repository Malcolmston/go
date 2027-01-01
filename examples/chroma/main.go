package main

import (
	"fmt"
	"github.com/malcolmston/chroma"
)

func main() {
	a, e := chroma.New("#336699")
	if e != nil {
		panic(e)
	}
	fmt.Println(a.Hex(), a.Luminance())
}
