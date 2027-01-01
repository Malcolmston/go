package main

import (
	"fmt"
	"goported.com/simple-statistics"
)

func main() {
	m, e := simplestatistics.Mean([]float64{1, 2, 3, 4, 5})
	if e != nil {
		panic(e)
	}
	fmt.Println(m)
}
