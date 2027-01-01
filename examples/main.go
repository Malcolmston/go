package main

import (
	"fmt"
	"goported.com/prettybytes"
)

func main() {
	s, err := prettybytes.Format(1234567, prettybytes.Options{})
	if err != nil {
		panic(err)
	}
	fmt.Println(s)
}
