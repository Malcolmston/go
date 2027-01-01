package main

import (
	"fmt"
	"goported.com/eventemitter3"
)

func main() {
	e := eventemitter3.New()
	e.Once("ready", func(a ...any) { fmt.Println(a...) })
	e.Emit("ready", "started")
	e.Emit("ready", "ignored")
}
