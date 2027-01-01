package mathjs

import "testing"

func TestMath(t *testing.T) {
	if n, e := GCD(12, 18); e != nil || n != 6 {
		t.Fatal(n, e)
	}
	if n, e := Combinations(5, 2); e != nil || n != 10 {
		t.Fatal(n, e)
	}
	if n, e := Dot([]float64{1, 2}, []float64{3, 4}); e != nil || n != 11 {
		t.Fatal(n, e)
	}
	if n, e := Determinant([][]float64{{1, 2}, {3, 4}}); e != nil || n != -2 {
		t.Fatal(n, e)
	}
	if _, e := Divide(1, 0); e == nil {
		t.Fatal("should reject division by zero")
	}
	if _, e := MatrixMultiply([][]float64{{1, 2}}, [][]float64{{1, 2}}); e == nil {
		t.Fatal("dimensions")
	}
}
