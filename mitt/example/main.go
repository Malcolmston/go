package main

import (
	"fmt"
	"goported.com/mitt"
)

func main() {
	b := mitt.New()
	b.On("*", func(e string, v any) { fmt.Println(e, v) })
	b.Emit("ready", true)
}
