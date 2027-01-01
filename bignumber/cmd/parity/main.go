package main

import (
	"encoding/json"
	lib "goported.com/bignumber"
	"os"
)

type Input struct {
	A, B        string
	DP, Mode, N int
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	i := c.Input
	a, e := lib.New(i.A)
	if e != nil {
		return nil, e
	}
	m := lib.Rounding(i.Mode)
	switch c.Fn {
	case "new":
		return a.String(), nil
	case "abs":
		return a.Abs().String(), nil
	case "neg":
		return a.Neg().String(), nil
	case "pow":
		v, e := a.Pow(i.N)
		return v.String(), e
	case "shift":
		v, e := a.Shift(i.N)
		return v.String(), e
	case "fixed":
		return a.ToFixed(i.DP, m)
	case "round":
		v, e := a.Round(i.DP, m)
		return v.String(), e
	}
	b, e := lib.New(i.B)
	if e != nil {
		return nil, e
	}
	switch c.Fn {
	case "plus":
		return a.Plus(b).String(), nil
	case "minus":
		return a.Minus(b).String(), nil
	case "times":
		return a.Times(b).String(), nil
	case "cmp":
		return a.Cmp(b), nil
	case "eq":
		return a.Equal(b), nil
	case "mod":
		v, e := a.Modulo(b)
		return v.String(), e
	default:
		v, e := a.Div(b, i.DP, m)
		return v.String(), e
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
