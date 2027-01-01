package main

import (
	"fmt"
	"github.com/malcolmston/jsonc"
)

func main() {
	v, e := jsonc.Parse("{ // comment\n\"retries\": 3,\n}", jsonc.Options{AllowTrailingComma: true})
	if e != nil {
		panic(e)
	}
	fmt.Println(v.(map[string]any)["retries"])
}
