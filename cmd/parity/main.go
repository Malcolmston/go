package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/ajv"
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
		Schema any
		Value  any
	}
	if json.Unmarshal(c.Input, &x) != nil {
		return failure(nil)
	}
	v, e := p.Validate(x.Schema, x.Value)
	if e != nil {
		return failure(e)
	}
	return v

}
