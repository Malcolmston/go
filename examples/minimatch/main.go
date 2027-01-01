package main

import (
	"fmt"
	"goported.com/minimatch"
)

func main() { fmt.Println(minimatch.Match("src/lib/main.go", "**/*.go", minimatch.Options{})) }
