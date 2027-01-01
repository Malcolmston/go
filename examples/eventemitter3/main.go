package main

import (
	"fmt"
	"github.com/malcolmston/eventemitter3"
)

func main() {
	e := eventemitter3.New()
	e.Once("ready", func(a ...any) { fmt.Println(a...) })
	e.Emit("ready", "started")
	e.Emit("ready", "ignored")
}
