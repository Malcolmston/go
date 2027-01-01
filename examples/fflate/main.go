package main

import (
	"fmt"
	"github.com/malcolmston/fflate"
)

func main() {
	b, e := fflate.Gzip([]byte("hello world"), 6)
	if e != nil {
		panic(e)
	}
	x, e := fflate.Gunzip(b)
	if e != nil {
		panic(e)
	}
	fmt.Println(string(x))
}
