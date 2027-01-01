package main

import (
	"encoding/json"
	"fmt"
	p "github.com/malcolmston/validator"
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
	var q struct {
		S, Other string
		Min, Max int
	}
	if e := json.Unmarshal(c.Input, &q); e != nil {
		return failure(e)
	}
	switch c.Fn {
	case "email":
		return p.IsEmail(q.S)
	case "uuid":
		return p.IsUUID(q.S)
	case "ip":
		return p.IsIP(q.S)
	case "integer":
		return p.IsInt(q.S)
	case "numeric":
		return p.IsNumeric(q.S)
	case "hex":
		return p.IsHexColor(q.S)
	case "json":
		return p.IsJSON(q.S)
	case "base64":
		return p.IsBase64(q.S)
	case "alpha":
		return p.IsAlpha(q.S)
	case "alnum":
		return p.IsAlphanumeric(q.S)
	case "bool":
		return p.IsBoolean(q.S)
	case "empty":
		return p.IsEmpty(q.S)
	case "len":
		return p.IsLength(q.S, q.Min, q.Max)
	case "contains":
		return p.Contains(q.S, q.Other)
	case "equals":
		return p.Equals(q.S, q.Other)
	}
	return nil
}
