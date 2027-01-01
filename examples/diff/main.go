package main

import (
	"fmt"
	"github.com/malcolmston/diff"
)

func main() {
	c, e := diff.DiffChars("hello", "hello!")
	if e != nil {
		panic(e)
	}
	for _, part := range c {
		fmt.Println(part.Added, part.Removed, part.Value)
	}
}
