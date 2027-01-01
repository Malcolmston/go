package main

import (
	"fmt"
	"goported.com/chroma"
)

func main() {
	a, e := chroma.New("#336699")
	if e != nil {
		panic(e)
	}
	fmt.Println(a.Hex(), a.Luminance())
}
