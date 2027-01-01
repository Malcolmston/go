package mathjs

import (
	"fmt"
	"math"
	"sort"
)

// scalarReal deliberately rejects nonreal and nonfinite arguments/results.
func scalarReal(x float64, fn func(float64) float64) (float64, error) {
	if !finite(x) {
		return 0, fmt.Errorf("non-finite argument")
	}
	z := fn(x)
	if !finite(z) {
		return 0, fmt.Errorf("non-finite or nonreal result")
	}
	return z, nil
}
func signReal(x float64) float64 {
	if x == 0 {
		return x
	}
	return math.Copysign(1, x)
}

// Abs evaluates abs on a finite real number.
func Abs(x float64) (float64, error) { return scalarReal(x, math.Abs) }

// Sign evaluates sign on a finite real number.
func Sign(x float64) (float64, error) { return scalarReal(x, signReal) }

// Ceil evaluates ceil on a finite real number.
func Ceil(x float64) (float64, error) { return scalarReal(x, math.Ceil) }

// Floor evaluates floor on a finite real number.
func Floor(x float64) (float64, error) { return scalarReal(x, math.Floor) }

// Fix evaluates fix on a finite real number.
func Fix(x float64) (float64, error) { return scalarReal(x, math.Trunc) }

// Sin evaluates sin on a finite real number.
func Sin(x float64) (float64, error) { return scalarReal(x, math.Sin) }

// Cos evaluates cos on a finite real number.
func Cos(x float64) (float64, error) { return scalarReal(x, math.Cos) }

// Tan evaluates tan on a finite real number.
func Tan(x float64) (float64, error) { return scalarReal(x, math.Tan) }

// Exp evaluates exp on a finite real number.
func Exp(x float64) (float64, error) { return scalarReal(x, math.Exp) }

// Log evaluates log on a finite real number.
func Log(x float64) (float64, error) { return scalarReal(x, math.Log) }

// Log10 evaluates log10 on a finite real number.
func Log10(x float64) (float64, error) { return scalarReal(x, math.Log10) }

// Cbrt evaluates cbrt on a finite real number.
func Cbrt(x float64) (float64, error) { return scalarReal(x, math.Cbrt) }

// Asin evaluates asin on a finite real number.
func Asin(x float64) (float64, error) { return scalarReal(x, math.Asin) }

// Acos evaluates acos on a finite real number.
func Acos(x float64) (float64, error) { return scalarReal(x, math.Acos) }

// Atan evaluates atan on a finite real number.
func Atan(x float64) (float64, error) { return scalarReal(x, math.Atan) }

// Min returns the minimum of a nonempty finite vector.
func Min(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	r := x[0]
	for _, v := range x[1:] {
		r = math.Min(r, v)
	}
	return r, nil
}

// Max returns the maximum of a nonempty finite vector.
func Max(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	r := x[0]
	for _, v := range x[1:] {
		r = math.Max(r, v)
	}
	return r, nil
}

// Median returns the middle value without mutating the input.
func Median(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	y := append([]float64(nil), x...)
	sort.Float64s(y)
	n := len(y)
	if n%2 != 0 {
		return y[n/2], nil
	}
	return y[n/2-1]/2 + y[n/2]/2, nil
}

// Prod multiplies the values in a nonempty finite vector.
func Prod(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	r := 1.0
	for _, v := range x {
		r *= v
	}
	if !finite(r) {
		return 0, fmt.Errorf("non-finite result")
	}
	return r, nil
}

// Variance uses mathjs's default unbiased sample normalization.
func Variance(x []float64) (float64, error) {
	if e := checked(x); e != nil {
		return 0, e
	}
	if len(x) == 1 {
		return 0, nil
	}
	mean, m2 := 0.0, 0.0
	for i, v := range x {
		d := v - mean
		mean += d / float64(i+1)
		m2 += d * (v - mean)
	}
	r := m2 / float64(len(x)-1)
	if !finite(r) {
		return 0, fmt.Errorf("non-finite result")
	}
	return r, nil
}

// Std returns the default sample standard deviation.
func Std(x []float64) (float64, error) {
	v, e := Variance(x)
	if e != nil {
		return 0, e
	}
	return math.Sqrt(v), nil
}
