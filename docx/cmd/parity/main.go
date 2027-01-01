// Command parity creates DOCX packages for external OOXML comparison.
package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"

	"github.com/malcolmston/go/docx"
)

type testCase struct {
	Input docx.Document
}

func main() {
	var cases []testCase
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	out := make([]map[string]any, len(cases))
	for i, c := range cases {
		data, err := docx.ToBuffer(&c.Input)
		if err != nil {
			out[i] = map[string]any{"error": "invalid"}
			continue
		}
		out[i] = map[string]any{"package": base64.StdEncoding.EncodeToString(data)}
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
