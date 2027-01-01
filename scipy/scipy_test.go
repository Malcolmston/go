package scipy

import (
	"math"
	"reflect"
	"testing"
)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-12 }
func TestNormal(t *testing.T) {
	n := Normal{Loc: 2, Scale: 3}
	p, err := n.PDF(2)
	if err != nil || !near(p, 1/(3*math.Sqrt(2*math.Pi))) {
		t.Fatal(p, err)
	}
	c, err := n.CDF(2)
	if err != nil || c != 0.5 {
		t.Fatal(c, err)
	}
	s, err := n.SF(2)
	if err != nil || s != 0.5 {
		t.Fatal(s, err)
	}
	tail, err := n.SF(32)
	if err != nil || tail <= 0 || tail >= 1e-20 {
		t.Fatal(tail, err)
	}
	if _, err := (Normal{Scale: 0}).CDF(1); err == nil {
		t.Fatal("invalid scale")
	}
	if _, err := n.PDF(math.Inf(1)); err == nil {
		t.Fatal("invalid x")
	}
	if Erf(0) != 0 || Erfc(0) != 1 {
		t.Fatal("special functions")
	}
}
func TestZScore(t *testing.T) {
	v := []float64{1, 2, 3}
	z, err := ZScore(v, 1)
	if err != nil || !reflect.DeepEqual(z, []float64{-1, 0, 1}) {
		t.Fatal(z, err)
	}
	if !reflect.DeepEqual(v, []float64{1, 2, 3}) {
		t.Fatal("input mutated")
	}
	for _, k := range [][]float64{nil, {1}, {2, 2}, {math.NaN(), 2}} {
		if _, err := ZScore(k, 0); err == nil {
			t.Fatal("expected error", k)
		}
	}
	if _, err := ZScore(v, 3); err == nil {
		t.Fatal("invalid ddof")
	}
}
func TestIntegration(t *testing.T) {
	y := []float64{0, 1, 4}
	s, err := Trapezoid(y, nil, 2)
	if err != nil || s != 6 {
		t.Fatal(s, err)
	}
	s, err = Trapezoid(y, []float64{2, 1, 0}, 5)
	if err != nil || s != -3 {
		t.Fatal(s, err)
	}
	got, err := CumulativeTrapezoid(y, nil, 1, true)
	if err != nil || !reflect.DeepEqual(got, []float64{0, 0.5, 3}) {
		t.Fatal(got, err)
	}
	got, err = CumulativeTrapezoid([]float64{7}, nil, 1, false)
	if err != nil || len(got) != 0 {
		t.Fatal(got, err)
	}
	if _, err := Trapezoid(y, []float64{0}, 1); err == nil {
		t.Fatal("wrong grid length")
	}
	if _, err := CumulativeTrapezoid(nil, nil, 1, false); err == nil {
		t.Fatal("empty sample")
	}
	if _, err := Trapezoid([]float64{math.MaxFloat64, math.MaxFloat64}, nil, 1); err == nil {
		t.Fatal("overflow")
	}
}
