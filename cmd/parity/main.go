package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/icaljs"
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

	var x string
	if json.Unmarshal(c.Input, &x) != nil {
		return failure(nil)
	}
	cal, e := p.Parse(x)
	if e != nil {
		return failure(e)
	}
	if c.Fn == "events" {
		v, e := cal.Events()
		if e != nil {
			return failure(e)
		}
		return v
	}
	if c.Fn == "version" {
		v, ok := cal.Property("version")
		if !ok {
			return ""
		}
		return v.Text()
	}
	return failure(nil)

}
