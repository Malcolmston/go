package main

import (
	"fmt"
	"github.com/malcolmston/turndown"
)

func main() {
	s, e := turndown.Turndown("<h1>Hello Go</h1><p><strong>Markdown</strong></p>")
	if e != nil {
		panic(e)
	}
	fmt.Println(s)
}
