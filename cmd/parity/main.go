package main

import (
	"encoding/json"
	lib "github.com/malcolmston/jszip"
	"os"
)

import "sort"

type Input struct {
	Entries []lib.Entry
	Deflate bool
	Archive []byte
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	i := c.Input
	if c.Fn == "encode" {
		return lib.Create(i.Entries, i.Deflate)
	}
	v, e := lib.Load(i.Archive)
	if e != nil {
		return nil, e
	}
	sort.Slice(v, func(i, j int) bool { return v[i].Name < v[j].Name })
	return v, nil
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
