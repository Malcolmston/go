package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/lrucache"
)

var _ = fmt.Errorf

type Step struct {
	Op, K string
	V     any
}
type Input struct {
	Max   int
	Steps []Step
}

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	c, e := lib.New[string, any](i.Max)
	if e != nil {
		return nil, e
	}
	out := make([]any, 0, len(i.Steps))
	for _, s := range i.Steps {
		switch s.Op {
		case "set":
			c.Set(s.K, s.V)
			out = append(out, nil)
		case "get":
			v, ok := c.Get(s.K)
			if ok {
				out = append(out, v)
			} else {
				out = append(out, nil)
			}
		case "peek":
			v, ok := c.Peek(s.K)
			if ok {
				out = append(out, v)
			} else {
				out = append(out, nil)
			}
		case "has":
			out = append(out, c.Has(s.K))
		case "delete":
			out = append(out, c.Delete(s.K))
		case "clear":
			c.Clear()
			out = append(out, nil)
		case "size":
			out = append(out, c.Len())
		case "keys":
			out = append(out, c.Keys())
		case "entries":
			a := make([][]any, 0)
			for _, p := range c.Entries() {
				a = append(a, []any{p.Key, p.Value})
			}
			out = append(out, a)
		default:
			return nil, fmt.Errorf("unknown op")
		}
	}
	return out, nil
}
