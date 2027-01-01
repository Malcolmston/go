package main

import (
	"fmt"
	"goported.com/nunjucks"
)

func main() {
	s, e := nunjucks.Render("Hello {{ name }}!", map[string]any{"name": "Go"})
	if e != nil {
		panic(e)
	}
	fmt.Println(s)
}
