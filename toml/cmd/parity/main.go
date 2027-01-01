package main

import (
	"encoding/json"
	"github.com/malcolmston/go/toml"
	"os"
)

type input struct {
	ID    string `json:"id"`
	Input string `json:"input"`
}

func main() {
	var cases []input
	if json.NewDecoder(os.Stdin).Decode(&cases) != nil {
		os.Exit(1)
	}
	out := make([]any, 0, len(cases))
	for _, c := range cases {
		v, e := toml.Parse(c.Input)
		if e != nil {
			out = append(out, map[string]any{"ok": false})
		} else {
			out = append(out, map[string]any{"ok": true, "value": v})
		}
	}
	if json.NewEncoder(os.Stdout).Encode(out) != nil {
		os.Exit(1)
	}
}
