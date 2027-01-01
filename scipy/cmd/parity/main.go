package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/malcolmston/go/scipy"
	"os"
)

type request struct {
	ID    string
	Fn    string
	Input json.RawMessage
}
type params struct {
	X           float64   `json:"x"`
	Loc         float64   `json:"loc"`
	Scale       float64   `json:"scale"`
	Y           []float64 `json:"y"`
	Grid        []float64 `json:"grid"`
	DX          float64   `json:"dx"`
	DDof        int       `json:"ddof"`
	InitialZero bool      `json:"initialZero"`
}

func use(r request) (any, error) {
	var p params
	if err := json.Unmarshal(r.Input, &p); err != nil {
		return nil, err
	}
	n := scipy.Normal{Loc: p.Loc, Scale: p.Scale}
	switch r.Fn {
	case "pdf":
		return n.PDF(p.X)
	case "cdf":
		return n.CDF(p.X)
	case "sf":
		return n.SF(p.X)
	case "erf":
		return scipy.Erf(p.X), nil
	case "erfc":
		return scipy.Erfc(p.X), nil
	case "zscore":
		return scipy.ZScore(p.Y, p.DDof)
	case "trap":
		return scipy.Trapezoid(p.Y, p.Grid, p.DX)
	case "cumtrap":
		return scipy.CumulativeTrapezoid(p.Y, p.Grid, p.DX, p.InitialZero)
	default:
		return nil, fmt.Errorf("unknown case function %q", r.Fn)
	}
}
func main() {
	s := bufio.NewScanner(os.Stdin)
	s.Buffer(make([]byte, 4096), 8<<20)
	out := json.NewEncoder(os.Stdout)
	for s.Scan() {
		var r request
		err := json.Unmarshal(s.Bytes(), &r)
		var v any
		if err == nil {
			v, err = use(r)
		}
		if err != nil {
			out.Encode(map[string]any{"id": r.ID, "ok": false, "error": err.Error()})
		} else {
			out.Encode(map[string]any{"id": r.ID, "ok": true, "value": v})
		}
	}
	if err := s.Err(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
