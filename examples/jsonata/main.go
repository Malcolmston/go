package main

import (
	"fmt"
	"github.com/malcolmston/jsonata"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	expr, err := jsonata.Compile("items.name")
	check(err)
	result, err := expr.Evaluate(map[string]any{"items": []map[string]any{{"name": "a"}, {"name": "b"}}})
	check(err)
	fmt.Println(result)
}
