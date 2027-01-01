package main

import (
	"encoding/json"
	lib "github.com/malcolmston/prettybytes"
	"os"
)

type Case struct {
	Input struct {
		N                    float64
		Binary, Bits, Signed bool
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
		v, e := lib.Format(a.N, lib.Options{Binary: a.Binary, Bits: a.Bits, Signed: a.Signed})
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
