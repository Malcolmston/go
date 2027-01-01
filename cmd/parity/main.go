package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/cronparser"
	"os"
	"time"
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

	var x struct{ Expr, Date string }
	if json.Unmarshal(c.Input, &x) != nil {
		return failure(nil)
	}
	e, err := p.Parse(x.Expr)
	if err != nil {
		return failure(err)
	}
	d, err := time.Parse(time.RFC3339Nano, x.Date)
	if err != nil {
		return failure(err)
	}
	var v time.Time
	if c.Fn == "next" {
		v, err = e.Next(d)
	} else {
		v, err = e.Prev(d)
	}
	if err != nil {
		return failure(err)
	}
	return v.Format("2006-01-02T15:04:05.000Z")

}
