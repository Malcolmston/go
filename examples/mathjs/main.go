package main

import (
	"fmt"
	"github.com/malcolmston/mathjs"
)

func main() {
	m, e := mathjs.MatrixMultiply([][]float64{{1, 2}, {3, 4}}, [][]float64{{2, 0}, {0, 2}})
	if e != nil {
		panic(e)
	}
	fmt.Println(m)
}
