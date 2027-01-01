package main

import (
	"fmt"
	"github.com/malcolmston/mustache"
)

func main() {
	s, e := mustache.Render("Hello {{name}}!", map[string]any{"name": "Go"})
	if e != nil {
		panic(e)
	}
	fmt.Println(s)
}
