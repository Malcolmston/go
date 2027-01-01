package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/quicklru"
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
	out := make([]any, 0)
	for _, s := range i.Steps {
		switch s.Op {
		case "set":
			c.Set(s.K, s.V)
			out = append(out, nil)
		case "get":
			v, _ := c.Get(s.K)
			out = append(out, v)
		case "peek":
			v, _ := c.Peek(s.K)
			out = append(out, v)
		case "has":
			out = append(out, c.Has(s.K))
		case "delete":
			out = append(out, c.Delete(s.K))
		case "clear":
			c.Clear()
			out = append(out, nil)
		case "size":
			out = append(out, c.Len())
		default:
			return nil, fmt.Errorf("unknown op")
		}
	}
	return out, nil
}
