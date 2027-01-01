package main

import (
	"fmt"
	"github.com/malcolmston/minimatch"
)

func main() { fmt.Println(minimatch.Match("src/lib/main.go", "**/*.go", minimatch.Options{})) }
