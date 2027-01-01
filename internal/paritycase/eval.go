package paritycase

import (
	"encoding/json"
	"fmt"
	lib "github.com/malcolmston/uuid"
)

var _ = fmt.Errorf

type Input struct {
	Op, S, Name, Namespace string
	Bytes                  []int
}

func Eval(raw json.RawMessage) (any, error) {
	var i Input
	if e := json.Unmarshal(raw, &i); e != nil {
		return nil, e
	}
	switch i.Op {
	case "validate":
		return lib.Validate(i.S), nil
	case "version":
		v, e := lib.Version(i.S)
		return v, e
	case "parse":
		u, e := lib.Parse(i.S)
		if e != nil {
			return nil, e
		}
		out := make([]int, 16)
		for k, v := range u {
			out[k] = int(v)
		}
		return out, nil
	case "stringify":
		b := make([]byte, len(i.Bytes))
		for k, v := range i.Bytes {
			b[k] = byte(v)
		}
		return lib.Stringify(b)
	case "v3":
		u, e := lib.V3(i.Name, i.Namespace)
		return u.String(), e
	case "v5":
		u, e := lib.V5(i.Name, i.Namespace)
		return u.String(), e
	case "v4":
		var b [16]byte
		for k, v := range i.Bytes {
			if k < 16 {
				b[k] = byte(v)
			}
		}
		return lib.V4FromBytes(b).String(), nil
	}
	return nil, fmt.Errorf("unknown operation")
}
