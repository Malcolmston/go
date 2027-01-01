package main

import (
	"fmt"
	"goported.com/micromatch"
)

func main() {
	fmt.Println(micromatch.Match([]string{"a.go", "b.js", "test.go"}, []string{"*.go", "!test.go"}, micromatch.Options{}))
}
