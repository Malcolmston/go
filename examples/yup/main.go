package main

import (
	"fmt"
	"github.com/malcolmston/yup"
)

func main() {
	s := yup.Object(map[string]yup.Schema{"name": yup.String().Required().Min(2), "active": yup.Boolean().Required()})
	fmt.Println(s.Validate(map[string]any{"name": "Ada", "active": true}))
}
