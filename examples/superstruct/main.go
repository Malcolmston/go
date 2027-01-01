package main

import (
	"fmt"
	"github.com/malcolmston/superstruct"
)

func main() {
	s := superstruct.Object(map[string]superstruct.Schema{"name": superstruct.String().Required().Min(2), "active": superstruct.Boolean().Required()})
	fmt.Println(s.Validate(map[string]any{"name": "Ada", "active": true}))
}
