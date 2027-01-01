package main

import (
	"fmt"
	"goported.com/sklearn"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	s := sklearn.NewStandardScaler(true, true)
	result, err := s.FitTransform([][]float64{{1}, {2}, {3}})
	check(err)
	fmt.Println(result)
}
