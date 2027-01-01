package main

import (
	"fmt"
	"goported.com/camelcase"
)

func main() { fmt.Println(camelcase.Convert("my favorite library", camelcase.Options{})) }
