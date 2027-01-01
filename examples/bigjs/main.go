package main

import (
	"fmt"
	"goported.com/bigjs"
)

func main() { a, _ := bigjs.New("0.1"); b, _ := bigjs.New("0.2"); fmt.Println(a.Plus(b)) }
