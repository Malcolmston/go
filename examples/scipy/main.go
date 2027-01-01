package main

import (
	"fmt"
	"goported.com/scipy"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() { p, err := (scipy.Normal{Scale: 1}).CDF(1.96); check(err); fmt.Println(p) }
