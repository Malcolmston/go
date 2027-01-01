package main

import (
	"fmt"
	"github.com/malcolmston/pako"
)

func main() {
	b, e := pako.Gzip([]byte("hello world"), 6)
	if e != nil {
		panic(e)
	}
	x, e := pako.Ungzip(b)
	if e != nil {
		panic(e)
	}
	fmt.Println(string(x))
}
