// Command basic demonstrates constructing, comparing and applying JSON patches.
package main

import (
	"encoding/json"
	"fmt"
	"log"

	"github.com/malcolmston/go/jsonpatch"
)

func main() {
	before := map[string]any{"tasks": []any{"write docs"}, "title": "draft"}
	after := map[string]any{"tasks": []any{"write docs", "publish"}, "title": "release"}
	patch, err := jsonpatch.Compare(before, after, true)
	if err != nil {
		log.Fatal(err)
	}
	result, err := jsonpatch.ApplyPatch(before, patch)
	if err != nil {
		log.Fatal(err)
	}
	data, err := json.MarshalIndent(result.NewDocument, "", "  ")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(string(data))
}
