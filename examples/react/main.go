package main

import (
	"fmt"
	"goported.com/react"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	html, err := react.RenderToString(react.H("p", nil, "hello"))
	check(err)
	fmt.Println(html)
}
