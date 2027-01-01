package main

import (
	"fmt"
	"github.com/malcolmston/camelcase"
)

func main() { fmt.Println(camelcase.Convert("my favorite library", camelcase.Options{})) }
