package main

import (
	"encoding/json"
	lib "github.com/malcolmston/csstree"
	"os"
)

type Case struct {
	Fn    string
	Input string
}

func run(c Case) (any, error) {
	if c.Fn == "declarations" || c.Fn == "generate-declarations" {
		d, e := lib.ParseDeclarations(c.Input)
		if e != nil {
			return nil, e
		}
		if c.Fn == "generate-declarations" {
			return lib.GenerateDeclarations(d), nil
		}
		return d, nil
	}
	r, e := lib.Parse(c.Input)
	if e != nil {
		return nil, e
	}
	if c.Fn == "generate" {
		return lib.Generate(r), nil
	}
	return r, nil
}
func main() {
	var in []Case
	if json.NewDecoder(os.Stdin).Decode(&in) != nil {
		os.Exit(1)
	}
	out := make([]any, len(in))
	for i, c := range in {
		v, e := run(c)
		if e != nil {
			out[i] = map[string]string{"error": "invalid input"}
		} else {
			out[i] = v
		}
	}
	if json.NewEncoder(os.Stdout).Encode(out) != nil {
		os.Exit(1)
	}
}
