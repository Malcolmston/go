package main

import (
	"fmt"
	"goported.com/nanoid"
)

func main() {
	id, e := nanoid.Custom("0123456789", 12)
	if e != nil {
		panic(e)
	}
	fmt.Println("Generated numeric ID of length", len(id))
}
