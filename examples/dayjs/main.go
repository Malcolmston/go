package main

import (
	"fmt"
	"github.com/malcolmston/dayjs"
)

func main() {
	d, e := dayjs.Parse("2024-01-31T12:00:00Z")
	if e != nil {
		panic(e)
	}
	v, e := d.Add(1, "month")
	if e != nil {
		panic(e)
	}
	fmt.Println(v.ISO())
}
