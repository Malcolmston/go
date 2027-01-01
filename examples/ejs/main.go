package main

import (
	"fmt"
	"github.com/malcolmston/ejs"
)

func main() {
	s, e := ejs.Render("Hello <%= name %>!", map[string]any{"name": "Go"})
	if e != nil {
		panic(e)
	}
	fmt.Println(s)
}
