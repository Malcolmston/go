package zod_test

import (
	"fmt"

	"github.com/malcolmston/go/zod"
)

func ExampleObject() {
	user := zod.Object(zod.Shape{
		"name": zod.String().Min(1),
		"age":  zod.Number().Int().Min(18).Optional(),
		"role": zod.String().Default("user"),
	})
	parsed, err := user.Parse(map[string]any{"name": "Ada"})
	if err != nil {
		panic(err)
	}
	data := parsed.(map[string]any)
	fmt.Println(data["name"], data["role"])
	// Output: Ada user
}
