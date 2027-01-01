package main

import (
	"fmt"
	"github.com/malcolmston/color"
)

func main() {
	a, e := color.New("#336699")
	if e != nil {
		panic(e)
	}
	fmt.Println(a.Hex(), a.Luminance())
}
