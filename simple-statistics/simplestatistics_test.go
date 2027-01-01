package simplestatistics

import "testing"

func TestStats(t *testing.T) {
	x := []float64{1, 2, 3, 4, 5}
	if v, e := Mean(x); e != nil || v != 3 {
		t.Fatal(v, e)
	}
	if v, e := SampleVariance(x); e != nil || v != 2.5 {
		t.Fatal(v, e)
	}
	if _, e := Mean(nil); e == nil {
		t.Fatal("expected error")
	}
	if v, e := LinearRegression([][2]float64{{0, 1}, {1, 3}, {2, 5}}); e != nil || v.M != 2 || v.B != 1 {
		t.Fatal(v, e)
	}
}
