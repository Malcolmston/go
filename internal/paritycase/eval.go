package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/plimit"
)

var _ = fmt.Errorf

type Input struct {
	Limit, Count int
	Fail         int
}

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	l, e := lib.New(i.Limit)
	if e != nil {
		return nil, e
	}
	gate := make(chan struct{})
	chs := make([]<-chan lib.Result, 0)
	for k := 0; k < i.Count; k++ {
		n := k
		chs = append(chs, l.Submit(func() (any, error) {
			<-gate
			if n == i.Fail {
				return nil, fmt.Errorf("failed")
			}
			return n * n, nil
		}))
	}
	active, pending := l.ActiveCount(), l.PendingCount()
	close(gate)
	out := make([]any, 0)
	for _, ch := range chs {
		r := <-ch
		if r.Err != nil {
			out = append(out, "error")
		} else {
			out = append(out, r.Value)
		}
	}
	return map[string]any{"active": active, "pending": pending, "results": out, "remaining": l.ActiveCount() + l.PendingCount()}, nil
}
