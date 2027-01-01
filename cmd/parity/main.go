package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/luxon"
	"os"
)

type Case struct {
	ID    string
	Fn    string
	Input json.RawMessage
}

func main() {
	var cases []Case
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	out := make([]any, len(cases))
	for i, c := range cases {
		out[i] = call(c)
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
}
func failure(err error) map[string]string { return map[string]string{"error": "invalid"} }
func call(c Case) any {

	var x struct {
		Date, Other, Unit, Pattern string
		N                          int
	}
	if json.Unmarshal(c.Input, &x) != nil {
		return failure(nil)
	}
	d, e := p.Parse(x.Date)
	if e != nil {
		return failure(e)
	}
	switch c.Fn {
	case "parse":
		return d.ISO()
	case "unix":
		return d.UnixMillis()
	case "add":
		v, e := d.Add(x.N, x.Unit)
		if e != nil {
			return failure(e)
		}
		return v.ISO()
	case "subtract":
		v, e := d.Subtract(x.N, x.Unit)
		if e != nil {
			return failure(e)
		}
		return v.ISO()
	case "start":
		v, e := d.StartOf(x.Unit)
		if e != nil {
			return failure(e)
		}
		return v.ISO()
	case "end":
		v, e := d.EndOf(x.Unit)
		if e != nil {
			return failure(e)
		}
		return v.ISO()
	case "diff":
		o, e := p.Parse(x.Other)
		if e != nil {
			return failure(e)
		}
		v, e := d.Diff(o, x.Unit)
		if e != nil {
			return failure(e)
		}
		return v
	case "format":
		return d.Format(x.Pattern)
	case "before", "after", "equal":
		o, e := p.Parse(x.Other)
		if e != nil {
			return failure(e)
		}
		switch c.Fn {
		case "before":
			return d.Before(o)
		case "after":
			return d.After(o)
		default:
			return d.Equal(o)
		}
	}
	return failure(nil)

}
