package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/superstruct"
	"os"
)

type Case struct {
	ID    string
	Fn    string
	Input json.RawMessage
}

func main() {
	var cases []Case
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	out := make([]any, len(cases))
	for i, c := range cases {
		out[i] = call(c)
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
}
func failure(err error) map[string]string { return map[string]string{"error": "invalid"} }
func call(c Case) any {

	var x struct {
		Value any
		Kind  string
	}
	if json.Unmarshal(c.Input, &x) != nil {
		return failure(nil)
	}
	var s p.Schema
	switch x.Kind {
	case "string":
		s = p.String()
	case "length":
		s = p.String().Min(2).Max(5)
	case "number":
		s = p.Number()
	case "integer":
		s = p.Number().Integer().Min(-5).Max(10)
	case "boolean":
		s = p.Boolean()
	case "array":
		s = p.Array(p.Number().Integer()).Min(1).Max(3)
	case "person":
		s = p.Object(map[string]p.Schema{"name": p.String().Required().Min(2), "age": p.Number().Integer().Min(0).Optional(), "active": p.Boolean().Required()})
	case "nullable":
		s = p.String().Nullable()
	case "required":
		s = p.String().Required()
	case "unknown":
		s = p.Object(map[string]p.Schema{"name": p.String().Required()}).AllowUnknown()
	default:
		return failure(nil)
	}
	return p.IsValid(x.Value, s)

}
