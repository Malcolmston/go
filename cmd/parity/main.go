package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/camelcase"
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
		Text                         string
		Parts                        []string
		PascalCase                   bool
		PreserveConsecutiveUppercase bool
	}
	if err := json.Unmarshal(c.Input, &q); err != nil {
		return failure(err)
	}
	o := p.Options{PascalCase: q.PascalCase, PreserveConsecutiveUppercase: q.PreserveConsecutiveUppercase}
	if c.Fn == "join" {
		return p.Join(q.Parts, o)
	}
	return p.Convert(q.Text, o)
}
