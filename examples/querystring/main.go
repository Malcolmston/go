package main

import (
	"fmt"
	"github.com/malcolmston/querystring"
)

func main() {
	v, e := querystring.Stringify(map[string]any{"search": "Go libraries", "page": 2}, querystring.Options{})
	if e != nil {
		panic(e)
	}
	fmt.Println(v)
}
