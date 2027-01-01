package main

import (
	"encoding/json"
	"fmt"
	"github.com/malcolmston/d3/array"
	"github.com/malcolmston/d3/scale"
	"os"
)

type Case struct {
	ID, Op  string
	Values  []float64
	X, Y, Z float64
	N       int
}
type Result struct {
	ID    string `json:"id"`
	Value any    `json:"value"`
}

func maybe(v float64, ok bool) any {
	if !ok {
		return nil
	}
	return v
}
func evaluate(c Case) any {
	switch c.Op {
	case "sum":
		return array.SumOf(c.Values)
	case "mean":
		return maybe(array.MeanOf(c.Values))
	case "median":
		return maybe(array.MedianOf(c.Values))
	case "variance":
		return maybe(array.VarianceOf(c.Values))
	case "deviation":
		return maybe(array.DeviationOf(c.Values))
	case "min":
		return maybe(array.MinOf(c.Values))
	case "max":
		return maybe(array.MaxOf(c.Values))
	case "quantile":
		return maybe(array.QuantileOf(c.Values, c.X))
	case "bisectLeft":
		return array.BisectLeft(c.Values, c.X)
	case "bisectRight":
		return array.BisectRight(c.Values, c.X)
	case "ticks":
		return array.Ticks(c.X, c.Y, c.N)
	case "range":
		return array.Range(c.X, c.Y, c.Z)
	case "scale":
		return scale.NewLinear().SetDomain(c.Values[0], c.Values[1]).SetRange(c.Values[2], c.Values[3]).Scale(c.X)
	default:
		panic("unknown fixed D3 operation")
	}
}
func main() {
	var cases []Case
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	out := make([]Result, 0, len(cases))
	for _, c := range cases {
		out = append(out, Result{c.ID, evaluate(c)})
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
