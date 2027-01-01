package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/nanoid"
)

var _ = fmt.Errorf

type Input struct {
	Alphabet string
	Size     int
	Default  bool
}

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	var s string
	var e error
	if i.Default {
		s, e = lib.New(i.Size)
		i.Alphabet = lib.Alphabet
	} else {
		s, e = lib.Custom(i.Alphabet, i.Size)
	}
	if e != nil {
		return nil, e
	}
	ok := true
	for _, b := range []byte(s) {
		found := false
		for _, a := range []byte(i.Alphabet) {
			if a == b {
				found = true
			}
		}
		if !found {
			ok = false
		}
	}
	return map[string]any{"length": len(s), "allowed": ok}, nil
}
