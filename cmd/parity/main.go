package main

import (
	"encoding/json"
	lib "github.com/malcolmston/humanize-duration"
	"os"
)

type Case struct {
	Input struct {
		N         float64
		Units     []string
		Largest   int
		Round     bool
		Delimiter *string
	}
}

func main() {
	var in []Case
	if json.NewDecoder(os.Stdin).Decode(&in) != nil {
		os.Exit(1)
	}
	out := make([]any, len(in))
	for i, c := range in {
		a := c.Input
		v, e := lib.Humanize(a.N, lib.Options{Units: a.Units, Largest: a.Largest, Round: a.Round, Delimiter: a.Delimiter})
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
