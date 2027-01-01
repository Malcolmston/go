package main

import (
	"encoding/json"
	lib "github.com/malcolmston/chroma"
	"os"
)

type Input struct {
	A, B, Mode string
	N          float64
	RGB, HSL   []float64
	Stops      []string
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	i := c.Input
	if c.Fn == "rgbfrom" {
		x, e := lib.RGB(i.RGB[0], i.RGB[1], i.RGB[2], 1)
		return x.RGB(), e
	}
	if c.Fn == "hslfrom" {
		x, e := lib.HSL(i.HSL[0], i.HSL[1], i.HSL[2], 1)
		return x.RGB(), e
	}
	if c.Fn == "scale" {
		stops := []lib.Color{}
		for _, s := range i.Stops {
			x, e := lib.New(s)
			if e != nil {
				return nil, e
			}
			stops = append(stops, x)
		}
		x, e := lib.Scale(stops, i.N, i.Mode)
		return []any{x.RGB(), x.A}, e
	}
	a, e := lib.New(i.A)
	if e != nil {
		return nil, e
	}
	switch c.Fn {
	case "hex":
		return a.Hex(), nil
	case "rgb":
		return a.RGB(), nil
	case "hsl":
		h := a.HSL()
		var hue any = h[0]
		if h[0] != h[0] {
			hue = nil
		}
		return []any{hue, h[1], h[2]}, nil
	case "alpha":
		return a.A, nil
	case "luminance":
		return a.Luminance(), nil
	}
	b, e := lib.New(i.B)
	if e != nil {
		return nil, e
	}
	if c.Fn == "contrast" {
		return lib.Contrast(a, b), nil
	}
	x, e := lib.Mix(a, b, i.N, i.Mode)
	return []any{x.RGB(), x.A}, e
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
