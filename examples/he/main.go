package main

import (
	"fmt"
	"github.com/malcolmston/he"
)

func main() { fmt.Println(he.Escape("<hello>&")); fmt.Println(he.Decode("&copy;")) }
