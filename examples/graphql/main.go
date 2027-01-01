package main

import (
	"fmt"
	"github.com/malcolmston/graphql"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	schema, err := graphql.BuildSchema("type Query { hello: String }")
	check(err)
	result := graphql.Execute(schema, "{ hello }", map[string]any{"hello": "world"})
	fmt.Println(result)
}
