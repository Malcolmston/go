package main

import (
	"fmt"
	"github.com/malcolmston/turf"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	km, err := turf.Distance(turf.Position{0, 0}, turf.Position{1, 0}, "kilometers")
	check(err)
	fmt.Println(km)
}
