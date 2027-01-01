package main

import (
	"fmt"
	"github.com/malcolmston/mitt"
)

func main() {
	b := mitt.New()
	b.On("*", func(e string, v any) { fmt.Println(e, v) })
	b.Emit("ready", true)
}
