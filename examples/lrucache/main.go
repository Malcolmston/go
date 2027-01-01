package main

import (
	"fmt"
	"github.com/malcolmston/lrucache"
)

func main() {
	c, e := lrucache.New[string, int](2)
	if e != nil {
		panic(e)
	}
	c.Set("a", 1)
	c.Set("b", 2)
	c.Get("a")
	c.Set("c", 3)
	fmt.Println(c.Keys())
}
