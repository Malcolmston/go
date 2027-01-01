package main

import (
	"fmt"
	"github.com/malcolmston/micromatch"
)

func main() {
	fmt.Println(micromatch.Match([]string{"a.go", "b.js", "test.go"}, []string{"*.go", "!test.go"}, micromatch.Options{}))
}
