package main

import (
	"encoding/json"
	lib "github.com/malcolmston/filesize"
	"os"
)

type Case struct {
	Input struct {
		N                float64
		Base2, IEC, Bits bool
		Round            *int
		Spacer           *string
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
		v, e := lib.Format(a.N, lib.Options{Base2: a.Base2, IEC: a.IEC, Bits: a.Bits, Round: a.Round, Spacer: a.Spacer})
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
