package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/papaparse"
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
	var q struct {
		Text           string
		Rows           [][]string
		Delimiter      string
		SkipEmptyLines bool
		Newline        string
	}
	if err := json.Unmarshal(c.Input, &q); err != nil {
		return failure(err)
	}
	o := p.Options{SkipEmptyLines: q.SkipEmptyLines, Newline: q.Newline}
	if len(q.Delimiter) == 1 {
		o.Delimiter = q.Delimiter[0]
	}
	if c.Fn == "parse" {
		a, e := p.Parse(q.Text, o)
		if e != nil {
			return failure(e)
		}
		return a
	}
	a, e := p.Unparse(q.Rows, o)
	if e != nil {
		return failure(e)
	}
	return a
}
