package sklearn

import (
	"math"
	"reflect"
	"testing"
)

func approx(a, b float64) bool { return math.Abs(a-b) < 1e-12 }
func TestScaler(t *testing.T) {
	x := [][]float64{{1, 4}, {2, 4}, {3, 4}}
	s := NewStandardScaler(true, true)
	fit, err := s.FitTransform(x)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(s.Mean(), []float64{2, 4}) || !approx(s.Variance()[0], 2.0/3) || s.Scale()[1] != 1 {
		t.Fatal(s.Mean(), s.Variance(), s.Scale())
	}
	if !approx(fit[0][0], -math.Sqrt(1.5)) || fit[0][1] != 0 {
		t.Fatal(fit)
	}
	back, err := s.InverseTransform(fit)
	if err != nil || !reflect.DeepEqual(back, x) {
		t.Fatal(back, err)
	}
	m := s.Mean()
	m[0] = 99
	if s.Mean()[0] != 2 {
		t.Fatal("leaked mutable state")
	}
	if err := s.Fit([][]float64{{1}, {1, 2}}); err == nil {
		t.Fatal("ragged")
	}
	if s.Mean()[0] != 2 {
		t.Fatal("invalid fit mutated estimator")
	}
	if _, err := s.Transform([][]float64{{1}}); err == nil {
		t.Fatal("feature mismatch")
	}
	if _, err := NewStandardScaler(true, true).Transform(x); err == nil {
		t.Fatal("unfitted")
	}
	no := NewStandardScaler(false, false)
	got, err := no.FitTransform(x)
	if err != nil || !reflect.DeepEqual(got, x) || no.Mean() != nil || no.Scale() != nil {
		t.Fatal(got, err)
	}
	got[0][0] = 99
	if x[0][0] != 1 {
		t.Fatal("aliased input")
	}
}
func TestRegression(t *testing.T) {
	m := NewLinearRegression(true)
	if err := m.Fit([]float64{1, 2, 3}, []float64{3, 5, 7}); err != nil {
		t.Fatal(err)
	}
	s, err := m.Coefficient()
	if err != nil || s != 2 {
		t.Fatal(s, err)
	}
	b, err := m.Intercept()
	if err != nil || b != 1 {
		t.Fatal(b, err)
	}
	got, err := m.Predict([]float64{0, 4})
	if err != nil || !reflect.DeepEqual(got, []float64{1, 9}) {
		t.Fatal(got, err)
	}
	r, err := m.Score([]float64{0, 4}, []float64{1, 9})
	if err != nil || r != 1 {
		t.Fatal(r, err)
	}
	if _, err := m.Score([]float64{0}, []float64{1}); err == nil {
		t.Fatal("score too small")
	}
	if err := m.Fit([]float64{1}, []float64{2, 3}); err == nil {
		t.Fatal("shape")
	}
	if err := m.Fit([]float64{math.NaN()}, []float64{2}); err == nil {
		t.Fatal("nan")
	}
	zero := NewLinearRegression(false)
	if err := zero.Fit([]float64{0, 0}, []float64{2, 3}); err != nil {
		t.Fatal(err)
	}
	s, _ = zero.Coefficient()
	if s != 0 {
		t.Fatal(s)
	}
	if _, err := NewLinearRegression(true).Predict([]float64{1}); err == nil {
		t.Fatal("unfitted")
	}
}
