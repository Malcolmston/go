package main

import (
	"encoding/json"
	lib "github.com/malcolmston/fractionjs"
	"os"
)

type Input struct {
	A, B string
	N    int
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	a, e := lib.New(c.Input.A)
	if e != nil {
		return nil, e
	}
	switch c.Fn {
	case "new":
		return a.String(), nil
	case "neg":
		return a.Neg().String(), nil
	case "abs":
		return a.Abs().String(), nil
	case "float":
		return a.Float64(), nil
	case "inverse":
		v, e := a.Inverse()
		return v.String(), e
	case "pow":
		v, e := a.Pow(c.Input.N)
		return v.String(), e
	}
	b, e := lib.New(c.Input.B)
	if e != nil {
		return nil, e
	}
	switch c.Fn {
	case "add":
		return a.Add(b).String(), nil
	case "sub":
		return a.Sub(b).String(), nil
	case "mul":
		return a.Mul(b).String(), nil
	case "div":
		v, e := a.Div(b)
		return v.String(), e
	case "cmp":
		return a.Cmp(b), nil
	default:
		return a.Equals(b), nil
	}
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
