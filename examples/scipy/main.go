package main

import (
	"fmt"
	"github.com/malcolmston/scipy"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() { p, err := (scipy.Normal{Scale: 1}).CDF(1.96); check(err); fmt.Println(p) }
