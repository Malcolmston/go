package main

import (
	"fmt"
	"github.com/malcolmston/zod"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	schema := zod.Object(zod.Shape{"name": zod.String().Min(1)})
	result := schema.SafeParse(map[string]any{"name": "Ada"})
	fmt.Println(result.Success, result.Data)
}
