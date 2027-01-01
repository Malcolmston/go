package main

import (
	"fmt"
	"github.com/malcolmston/toml"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() { cfg, err := toml.Parse(`title = "Example"`); check(err); fmt.Println(cfg) }
