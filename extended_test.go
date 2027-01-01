package mathjs

import (
	"math"
	"reflect"
	"testing"
)

func TestExtended(t *testing.T) {
	input := []float64{4, 1, 3, 2}
	m, err := Median(input)
	if err != nil || m != 2.5 || !reflect.DeepEqual(input, []float64{4, 1, 3, 2}) {
		t.Fatal(m, err, input)
	}
	v, err := Variance([]float64{1, 2, 3})
	if err != nil || v != 1 {
		t.Fatal(v, err)
	}
	if _, err := Log(-1); err == nil {
		t.Fatal("negative real log accepted")
	}
	if _, err := Asin(2); err == nil {
		t.Fatal("nonreal result accepted")
	}
	if _, err := Exp(1000); err == nil {
		t.Fatal("overflow accepted")
	}
	if _, err := Min(nil); err == nil {
		t.Fatal("empty input accepted")
	}
	if _, err := Prod([]float64{math.Inf(1)}); err == nil {
		t.Fatal("infinite input accepted")
	}
}
