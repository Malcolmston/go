package main

import (
	"fmt"
	"github.com/malcolmston/ajv"
)

func main() {
	v, err := ajv.Compile(ajv.Schema{"type": "object", "required": []string{"name"}})
	if err != nil {
		panic(err)
	}
	fmt.Println(v.Validate(map[string]any{"name": "Ada"}))
}
