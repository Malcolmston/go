package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/mitt"
)

var _ = fmt.Errorf

type Step struct {
	Op, Event, Label string
	Value            any
}
type Input struct{ Steps []Step }

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	b := lib.New()
	ids := map[string]lib.ID{}
	calls := make([]any, 0)
	out := make([]any, 0)
	for _, s := range i.Steps {
		switch s.Op {
		case "on":
			label := s.Label
			ids[label] = b.On(s.Event, func(event string, value any) { calls = append(calls, []any{label, event, value}) })
			out = append(out, nil)
		case "off":
			b.Off(s.Event, ids[s.Label])
			out = append(out, nil)
		case "emit":
			calls = make([]any, 0)
			b.Emit(s.Event, s.Value)
			out = append(out, calls)
		case "count":
			out = append(out, b.Count(s.Event))
		case "clear":
			b.Clear()
			out = append(out, nil)
		case "removeAll":
			b.RemoveAll(s.Event)
			out = append(out, nil)
		default:
			return nil, fmt.Errorf("unknown op")
		}
	}
	return out, nil
}
