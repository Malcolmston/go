package main

import (
	"fmt"
	"goported.com/he"
)

func main() { fmt.Println(he.Escape("<hello>&")); fmt.Println(he.Decode("&copy;")) }
