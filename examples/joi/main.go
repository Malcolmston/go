package main

import (
	"fmt"
	"github.com/malcolmston/joi"
)

func main() {
	s := joi.Object(map[string]joi.Schema{"name": joi.String().Required().Min(2), "active": joi.Boolean().Required()})
	fmt.Println(s.Validate(map[string]any{"name": "Ada", "active": true}))
}
