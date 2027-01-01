package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/he"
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
		Text               string
		Decimal            bool
		EncodeEverything   bool
		AllowUnsafeSymbols bool
	}
	if err := json.Unmarshal(c.Input, &q); err != nil {
		return failure(err)
	}
	switch c.Fn {
	case "encode":
		return p.Encode(q.Text, p.Options{Decimal: q.Decimal, EncodeEverything: q.EncodeEverything, AllowUnsafeSymbols: q.AllowUnsafeSymbols})
	case "decode":
		return p.Decode(q.Text)
	case "escape":
		return p.Escape(q.Text)
	default:
		return p.Unescape(q.Text)
	}
}
