package main

import (
	"fmt"
	"goported.com/diff"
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
