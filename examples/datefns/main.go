package main

import (
	"fmt"
	"github.com/malcolmston/datefns"
)

func main() {
	d, e := datefns.Parse("2024-01-31T12:00:00Z")
	if e != nil {
		panic(e)
	}
	v, e := d.Add(1, "month")
	if e != nil {
		panic(e)
	}
	fmt.Println(v.ISO())
}
