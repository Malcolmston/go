package main

import (
	"fmt"
	"github.com/malcolmston/decimal"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	a, err := decimal.New("0.1")
	check(err)
	b, err := decimal.New("0.2")
	check(err)
	fmt.Println(a.Plus(b))
}
