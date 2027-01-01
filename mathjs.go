// Package mathjs provides selected finite-number, vector and matrix mathematics.
package mathjs

import (
	"fmt"
	"math"
)

func finite(n float64) bool { return !math.IsNaN(n) && !math.IsInf(n, 0) }
func integer(n float64) bool {
	return finite(n) && math.Trunc(n) == n && math.Abs(n) <= 9007199254740991
}
func Add(a, b float64) float64      { return a + b }
func Subtract(a, b float64) float64 { return a - b }
func Multiply(a, b float64) float64 { return a * b }
func Divide(a, b float64) (float64, error) {
	if b == 0 {
		return 0, fmt.Errorf("division by zero")
	}
	return a / b, nil
}
func Pow(a, b float64) (float64, error) {
	z := math.Pow(a, b)
	if !finite(z) {
		return 0, fmt.Errorf("nonfinite result")
	}
	return z, nil
}
func Mod(a, b float64) (float64, error) {
	if b == 0 {
		return a, nil
	}
	if !finite(a) || !finite(b) {
		return 0, fmt.Errorf("non-finite")
	}
	return a - b*math.Floor(a/b), nil
}
func Sqrt(n float64) (float64, error) {
	if n < 0 || !finite(n) {
		return 0, fmt.Errorf("not a finite real square root")
	}
	return math.Sqrt(n), nil
}
func Round(n float64, places int) (float64, error) {
	if !finite(n) || places < 0 || places > 12 {
		return 0, fmt.Errorf("invalid rounding")
	}
	p := math.Pow10(places)
	return math.Round(n*p) / p, nil
}
func GCD(a, b float64) (float64, error) {
	if !integer(a) || !integer(b) {
		return 0, fmt.Errorf("integers required")
	}
	a, b = math.Abs(a), math.Abs(b)
	for b != 0 {
		a, b = b, math.Mod(a, b)
	}
	return a, nil
}
func LCM(a, b float64) (float64, error) {
	g, e := GCD(a, b)
	if e != nil {
		return 0, e
	}
	if a == 0 || b == 0 {
		return 0, nil
	}
	return math.Abs(a / g * b), nil
}
func Factorial(n float64) (float64, error) {
	if !integer(n) || n < 0 || n > 170 {
		return 0, fmt.Errorf("integer 0..170 required")
	}
	r := 1.0
	for i := 2.0; i <= n; i++ {
		r *= i
	}
	return r, nil
}
func Combinations(n, k float64) (float64, error) {
	if !integer(n) || !integer(k) || n < 0 || k < 0 || k > n || n > 170 {
		return 0, fmt.Errorf("invalid combinations")
	}
	k = math.Min(k, n-k)
	p := 1.0
	for i := 1.0; i <= k; i++ {
		p *= ((n - k + i) / i)
	}
	return math.Round(p), nil
}
func checked(x []float64) error {
	if len(x) == 0 {
		return fmt.Errorf("empty vector")
	}
	for _, v := range x {
		if !finite(v) {
			return fmt.Errorf("non-finite value")
		}
	}
	return nil
}
func Sum(x []float64) float64 {
	s := 0.0
	for _, v := range x {
		s += v
	}
	return s
}
func Mean(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	return Sum(x) / float64(len(x)), nil
}
func Dot(a, b []float64) (float64, error) {
	if len(a) != len(b) {
		return 0, fmt.Errorf("different vector lengths")
	}
	if e := checked(a); e != nil {
		return 0, e
	}
	if e := checked(b); e != nil {
		return 0, e
	}
	s := 0.0
	for i, v := range a {
		s += v * b[i]
	}
	return s, nil
}
func Cross(a, b []float64) ([]float64, error) {
	if len(a) != 3 || len(b) != 3 {
		return nil, fmt.Errorf("3D vectors required")
	}
	if e := checked(a); e != nil {
		return nil, e
	}
	if e := checked(b); e != nil {
		return nil, e
	}
	return []float64{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}, nil
}
func Norm(a []float64) (float64, error) {
	if e := checked(a); e != nil {
		return 0, e
	}
	r := 0.0
	for _, v := range a {
		r = math.Hypot(r, v)
	}
	return r, nil
}
func dims(a [][]float64) (int, int, error) {
	if len(a) == 0 || len(a) > 256 || len(a[0]) == 0 || len(a[0]) > 256 {
		return 0, 0, fmt.Errorf("nonempty bounded matrix required")
	}
	n := len(a[0])
	for _, r := range a {
		if len(r) != n {
			return 0, 0, fmt.Errorf("ragged matrix")
		}
		if e := checked(r); e != nil {
			return 0, 0, e
		}
	}
	return len(a), n, nil
}
func Transpose(a [][]float64) ([][]float64, error) {
	m, n, e := dims(a)
	if e != nil {
		return nil, e
	}
	out := make([][]float64, n)
	for j := 0; j < n; j++ {
		out[j] = make([]float64, m)
		for i := 0; i < m; i++ {
			out[j][i] = a[i][j]
		}
	}
	return out, nil
}
func MatrixMultiply(a, b [][]float64) ([][]float64, error) {
	m, k, e := dims(a)
	if e != nil {
		return nil, e
	}
	q, n, e := dims(b)
	if e != nil || k != q {
		return nil, fmt.Errorf("matrix dimensions mismatch")
	}
	out := make([][]float64, m)
	for i := 0; i < m; i++ {
		out[i] = make([]float64, n)
		for j := 0; j < n; j++ {
			for z := 0; z < k; z++ {
				out[i][j] += a[i][z] * b[z][j]
			}
		}
	}
	return out, nil
}
func MatrixAdd(a, b [][]float64) ([][]float64, error) {
	m, n, e := dims(a)
	if e != nil {
		return nil, e
	}
	p, q, e := dims(b)
	if e != nil || m != p || n != q {
		return nil, fmt.Errorf("matrix dimensions mismatch")
	}
	out := make([][]float64, m)
	for i := 0; i < m; i++ {
		out[i] = make([]float64, n)
		for j := 0; j < n; j++ {
			out[i][j] = a[i][j] + b[i][j]
		}
	}
	return out, nil
}
func Determinant(a [][]float64) (float64, error) {
	m, n, e := dims(a)
	if e != nil || m != n {
		return 0, fmt.Errorf("square matrix required")
	}
	b := make([][]float64, n)
	for i := range b {
		b[i] = append([]float64(nil), a[i]...)
	}
	d := 1.0
	for i := 0; i < n; i++ {
		p := i
		for j := i + 1; j < n; j++ {
			if math.Abs(b[j][i]) > math.Abs(b[p][i]) {
				p = j
			}
		}
		if b[p][i] == 0 {
			return 0, nil
		}
		if p != i {
			b[i], b[p] = b[p], b[i]
			d = -d
		}
		v := b[i][i]
		d *= v
		for j := i + 1; j < n; j++ {
			q := b[j][i] / v
			for k := i + 1; k < n; k++ {
				b[j][k] -= q * b[i][k]
			}
		}
	}
	return d, nil
}
