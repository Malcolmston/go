package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/malcolmston/go/sklearn"
	"os"
)

type request struct {
	ID, Fn string
	Input  json.RawMessage
}

func use(r request) (any, error) {
	switch r.Fn {
	case "scaler":
		var p struct {
			X, Test           [][]float64
			WithMean, WithStd bool
		}
		if err := json.Unmarshal(r.Input, &p); err != nil {
			return nil, err
		}
		s := sklearn.NewStandardScaler(p.WithMean, p.WithStd)
		fit, err := s.FitTransform(p.X)
		if err != nil {
			return nil, err
		}
		test, err := s.Transform(p.Test)
		if err != nil {
			return nil, err
		}
		back, err := s.InverseTransform(test)
		if err != nil {
			return nil, err
		}
		return map[string]any{"mean": s.Mean(), "variance": s.Variance(), "scale": s.Scale(), "fit": fit, "test": test, "inverse": back}, nil
	case "regression":
		var p struct {
			X, Y, Test, TestY []float64
			FitIntercept      bool
		}
		if err := json.Unmarshal(r.Input, &p); err != nil {
			return nil, err
		}
		m := sklearn.NewLinearRegression(p.FitIntercept)
		if err := m.Fit(p.X, p.Y); err != nil {
			return nil, err
		}
		coef, err := m.Coefficient()
		if err != nil {
			return nil, err
		}
		b, err := m.Intercept()
		if err != nil {
			return nil, err
		}
		pred, err := m.Predict(p.Test)
		if err != nil {
			return nil, err
		}
		score, err := m.Score(p.Test, p.TestY)
		if err != nil {
			return nil, err
		}
		return map[string]any{"coef": coef, "intercept": b, "pred": pred, "score": score}, nil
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
