package main

import (
	"fmt"
	"goported.com/decamelize"
)

func main() { fmt.Println(decamelize.Convert("someURLThing", decamelize.Options{})) }
