package main

import (
	"fmt"
	"github.com/malcolmston/xmlparser"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	parser := xmlparser.NewXMLParser()
	result, err := parser.Parse(`<r><x>42</x></r>`)
	check(err)
	fmt.Println(result)
}
