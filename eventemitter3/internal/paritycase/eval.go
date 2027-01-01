package paritycase

import (
	"encoding/json"
	"fmt"
	lib "goported.com/eventemitter3"
)

var _ = fmt.Errorf

type Step struct {
	Op, Event, Label string
	Args             []any
}
type Input struct{ Steps []Step }

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	em := lib.New()
	ids := map[string]lib.ID{}
	calls := make([]any, 0)
	out := make([]any, 0)
	for _, s := range i.Steps {
		switch s.Op {
		case "on", "once":
			label := s.Label
			fn := func(a ...any) { calls = append(calls, append([]any{label}, a...)) }
			if s.Op == "once" {
				ids[label] = em.Once(s.Event, fn)
			} else {
				ids[label] = em.On(s.Event, fn)
			}
			out = append(out, nil)
		case "emit":
			calls = make([]any, 0)
			b := em.Emit(s.Event, s.Args...)
			out = append(out, map[string]any{"had": b, "calls": calls})
		case "off":
			em.Off(s.Event, ids[s.Label])
			out = append(out, nil)
		case "removeAll":
			em.RemoveAll(s.Event)
			out = append(out, nil)
		case "clear":
			em.Clear()
			out = append(out, nil)
		case "count":
			out = append(out, em.ListenerCount(s.Event))
		case "names":
			out = append(out, em.EventNames())
		default:
			return nil, fmt.Errorf("unknown op")
		}
	}
	return out, nil
}
