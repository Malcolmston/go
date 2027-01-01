package main

import (
	"fmt"
	"goported.com/quicklru"
)

func main() {
	c, e := quicklru.New[string, int](2)
	if e != nil {
		panic(e)
	}
	c.Set("x", 42)
	v, _ := c.Get("x")
	fmt.Println(v, c.Len())
}
