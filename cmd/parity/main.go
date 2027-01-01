package main

import (
	"encoding/json"
	"github.com/malcolmston/minimatch/internal/paritycase"
	"os"
)

type Case struct {
	ID    string          `json:"id"`
	Input json.RawMessage `json:"input"`
}

func main() {
	var x struct {
		Cases []Case `json:"cases"`
	}
	if e := json.NewDecoder(os.Stdin).Decode(&x); e != nil {
		panic(e)
	}
	out := make([]any, 0, len(x.Cases))
	for _, c := range x.Cases {
		v, e := paritycase.Eval(c.Input)
		if e != nil {
			out = append(out, map[string]any{"ok": false})
		} else {
			out = append(out, map[string]any{"ok": true, "value": v})
		}
	}
	if e := json.NewEncoder(os.Stdout).Encode(out); e != nil {
		panic(e)
	}
}
