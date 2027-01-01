package numpy

import (
	"math"
	"reflect"
	"testing"
)

func TestNonFiniteSortAndSearch(t *testing.T) {
	a := FromSlice([]float64{math.NaN(), 3, math.NaN(), 1, 3, math.Inf(-1)})
	sorted := a.Sort()
	d := sorted.Data()
	if !reflect.DeepEqual(d[:4], []float64{math.Inf(-1), 1, 3, 3}) || !math.IsNaN(d[4]) || !math.IsNaN(d[5]) {
		t.Fatalf("Sort = %v; expected numbers in order followed by NaNs", d)
	}
	if got := a.Argsort().Data(); !reflect.DeepEqual(got, []float64{5, 3, 1, 4, 0, 2}) {
		t.Fatalf("Argsort = %v; expected stable ordering with NaNs last", got)
	}
	if got := sorted.SearchSorted(math.NaN()); got != 4 {
		t.Fatalf("SearchSorted(NaN) = %d; want 4", got)
	}
	if got := sorted.SearchSorted(4); got != 4 {
		t.Fatalf("SearchSorted(4) = %d; want 4", got)
	}
	unique := a.Unique().Data()
	if len(unique) != 4 || !reflect.DeepEqual(unique[:3], []float64{math.Inf(-1), 1, 3}) || !math.IsNaN(unique[3]) {
		t.Fatalf("Unique = %v; expected one NaN at the end", unique)
	}
}

func TestAllCloseNonFinite(t *testing.T) {
	for _, tc := range []struct {
		x, y, tol float64
		want      bool
	}{
		{math.NaN(), 1, 1e-9, false},
		{math.NaN(), math.NaN(), 1e-9, false},
		{math.Inf(1), math.Inf(1), 1e-9, true},
		{math.Inf(1), math.Inf(-1), math.Inf(1), false},
		{math.Inf(1), 1, math.Inf(1), false},
		{1, 2, math.NaN(), false},
	} {
		if got := FromSlice([]float64{tc.x}).AllClose(FromSlice([]float64{tc.y}), tc.tol); got != tc.want {
			t.Errorf("AllClose(%v, %v, %v) = %v; want %v", tc.x, tc.y, tc.tol, got, tc.want)
		}
	}
}
