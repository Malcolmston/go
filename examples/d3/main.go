package main

import (
	"fmt"
	"github.com/malcolmston/d3/scale"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() { x := scale.NewLinear().SetDomain(0, 100).SetRange(0, 640); fmt.Println(x.Scale(50)) }
