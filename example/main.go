package main

import (
	"fmt"
	"github.com/malcolmston/decamelize"
)

func main() { fmt.Println(decamelize.Convert("someURLThing", decamelize.Options{})) }
