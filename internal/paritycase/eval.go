package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/minimatch"
)

var _ = fmt.Errorf

type Input struct {
	Value, Pattern                              string
	Dot, NoCase, MatchBase, NoNegate, NoComment bool
}

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	return lib.Match(i.Value, i.Pattern, lib.Options{Dot: i.Dot, NoCase: i.NoCase, MatchBase: i.MatchBase, NoNegate: i.NoNegate, NoComment: i.NoComment}), nil
}
