// Command parity evaluates decimal.js-shaped JSON requests.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"github.com/malcolmston/go/decimal"
	"os"
)

type Input struct {
	A, B      string
	Precision int
	Rounding  *decimal.Rounding
	Places    int
	Digits    int
}
type Case struct {
	Fn    string
	Input Input
}

func failure(err error) map[string]any {
	name := "invalid"
	if errors.Is(err, decimal.ErrDivisionByZero) {
		name = "non-finite"
	}
	if errors.Is(err, decimal.ErrRange) {
		name = "range"
	}
	return map[string]any{"error": name}
}
func run(c Case) any {
	p := c.Input
	precision := p.Precision
	if precision == 0 {
		precision = 20
	}
	mode := decimal.RoundHalfUp
	if p.Rounding != nil {
		mode = *p.Rounding
	}
	ctx, err := decimal.NewContext(precision, mode)
	if err != nil {
		return failure(err)
	}
	a, err := ctx.New(p.A)
	if err != nil {
		return failure(err)
	}
	switch c.Fn {
	case "new", "string":
		return a.String()
	case "neg":
		return a.Neg().String()
	case "abs":
		return a.Abs().String()
	case "isZero":
		return a.IsZero()
	case "isNegative":
		return a.IsNegative()
	case "toFixed":
		out, e := a.ToFixed(p.Places)
		if e != nil {
			return failure(e)
		}
		return out
	case "toDecimalPlaces":
		out, e := a.ToDecimalPlaces(p.Places)
		if e != nil {
			return failure(e)
		}
		return out.String()
	case "toSignificantDigits":
		out, e := a.ToSignificantDigits(p.Digits)
		if e != nil {
			return failure(e)
		}
		return out.String()
	}
	b, err := ctx.New(p.B)
	if err != nil {
		return failure(err)
	}
	switch c.Fn {
	case "plus":
		return a.Plus(b).String()
	case "minus":
		return a.Minus(b).String()
	case "times":
		return a.Times(b).String()
	case "div":
		out, e := a.Div(b)
		if e != nil {
			return failure(e)
		}
		return out.String()
	case "cmp":
		return a.Cmp(b)
	case "eq":
		return a.Equal(b)
	}
	return map[string]any{"error": "unsupported"}
}
func main() {
	var cases []Case
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	results := make([]any, len(cases))
	for i, c := range cases {
		results[i] = run(c)
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
