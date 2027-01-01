package main

import (
	"fmt"
	"github.com/malcolmston/jsonpatch"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	doc := map[string]any{"count": 1}
	result, err := jsonpatch.ApplyPatch(doc, []jsonpatch.Operation{{Op: "replace", Path: "/count", Value: 2}})
	check(err)
	fmt.Println(result.NewDocument)
}
