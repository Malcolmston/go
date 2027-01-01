// Package simplestatistics implements descriptive statistics for finite numeric samples.
package simplestatistics

import (
	"fmt"
	"math"
	"sort"
)

func checked(x []float64, n int) error {
	if len(x) < n {
		return fmt.Errorf("insufficient samples")
	}
	for _, v := range x {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return fmt.Errorf("non-finite sample")
		}
	}
	return nil
}
func Sum(x []float64) float64 {
	sum, c := 0.0, 0.0
	for _, v := range x {
		y := v - c
		t := sum + y
		c = (t - sum) - y
		sum = t
	}
	return sum
}
func Product(x []float64) float64 {
	p := 1.0
	for _, v := range x {
		p *= v
	}
	return p
}
func Mean(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	return Sum(x) / float64(len(x)), nil
}
func sorted(x []float64) []float64 { y := append([]float64(nil), x...); sort.Float64s(y); return y }
func Min(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	m := x[0]
	for _, v := range x {
		if v < m {
			m = v
		}
	}
	return m, nil
}
func Max(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	m := x[0]
	for _, v := range x {
		if v > m {
			m = v
		}
	}
	return m, nil
}
func Median(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	y := sorted(x)
	n := len(y)
	if n%2 == 1 {
		return y[n/2], nil
	}
	return (y[n/2-1] + y[n/2]) / 2, nil
}

// Quantile uses linearly interpolated order statistics (type 7).
func Quantile(x []float64, p float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	if p < 0 || p > 1 || math.IsNaN(p) {
		return 0, fmt.Errorf("invalid quantile")
	}
	y := sorted(x)
	h := float64(len(y)-1) * p
	i := int(math.Floor(h))
	if i == len(y)-1 {
		return y[i], nil
	}
	return y[i] + (h-float64(i))*(y[i+1]-y[i]), nil
}
func variance(x []float64, sample bool) (float64, error) {
	n := 1
	if sample {
		n = 2
	}
	if e := checked(x, n); e != nil {
		return 0, e
	}
	m, _ := Mean(x)
	s := 0.0
	for _, v := range x {
		d := v - m
		s += d * d
	}
	return s / float64(len(x)-n+1), nil
}
func Variance(x []float64) (float64, error)          { return variance(x, false) }
func SampleVariance(x []float64) (float64, error)    { return variance(x, true) }
func StandardDeviation(x []float64) (float64, error) { v, e := Variance(x); return math.Sqrt(v), e }
func SampleStandardDeviation(x []float64) (float64, error) {
	v, e := SampleVariance(x)
	return math.Sqrt(v), e
}
func MedianAbsoluteDeviation(x []float64) (float64, error) {
	m, e := Median(x)
	if e != nil {
		return 0, e
	}
	d := make([]float64, len(x))
	for i, v := range x {
		d[i] = math.Abs(v - m)
	}
	return Median(d)
}
func MeanAbsoluteDeviation(x []float64) (float64, error) {
	m, e := Mean(x)
	if e != nil {
		return 0, e
	}
	s := 0.0
	for _, v := range x {
		s += math.Abs(v - m)
	}
	return s / float64(len(x)), nil
}
func HarmonicMean(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	s := 0.0
	for _, v := range x {
		if v <= 0 {
			return 0, fmt.Errorf("nonpositive sample")
		}
		s += 1 / v
	}
	return float64(len(x)) / s, nil
}
func GeometricMean(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	s := 0.0
	zero := false
	for _, v := range x {
		if v < 0 {
			return 0, fmt.Errorf("negative sample")
		}
		if v == 0 {
			zero = true
			continue
		}
		s += math.Log(v)
	}
	if zero {
		return 0, nil
	}
	return math.Exp(s / float64(len(x))), nil
}
func RootMeanSquare(x []float64) (float64, error) {
	if e := checked(x, 1); e != nil {
		return 0, e
	}
	s := 0.0
	for _, v := range x {
		s += v * v
	}
	return math.Sqrt(s / float64(len(x))), nil
}
func SampleCovariance(x, y []float64) (float64, error) {
	if len(x) != len(y) {
		return 0, fmt.Errorf("length mismatch")
	}
	if e := checked(x, 2); e != nil {
		return 0, e
	}
	if e := checked(y, 2); e != nil {
		return 0, e
	}
	a, _ := Mean(x)
	b, _ := Mean(y)
	s := 0.0
	for i, v := range x {
		s += (v - a) * (y[i] - b)
	}
	return s / float64(len(x)-1), nil
}
func SampleCorrelation(x, y []float64) (float64, error) {
	c, e := SampleCovariance(x, y)
	if e != nil {
		return 0, e
	}
	a, _ := SampleStandardDeviation(x)
	b, _ := SampleStandardDeviation(y)
	if a == 0 || b == 0 {
		return 0, fmt.Errorf("constant sample")
	}
	return c / (a * b), nil
}

type Regression struct {
	M float64 `json:"m"`
	B float64 `json:"b"`
}

func LinearRegression(points [][2]float64) (Regression, error) {
	if len(points) == 0 {
		return Regression{}, fmt.Errorf("empty data")
	}
	if len(points) == 1 {
		return Regression{B: points[0][1]}, nil
	}
	x, y := make([]float64, len(points)), make([]float64, len(points))
	for i, p := range points {
		x[i] = p[0]
		y[i] = p[1]
	}
	c, e := SampleCovariance(x, y)
	if e != nil {
		return Regression{}, e
	}
	v, e := SampleVariance(x)
	if e != nil || v == 0 {
		return Regression{}, fmt.Errorf("constant x")
	}
	a, _ := Mean(x)
	b, _ := Mean(y)
	m := c / v
	return Regression{m, b - m*a}, nil
}
