// Package scipy provides a focused standard-library-only numerical subset of SciPy.
package scipy

import (
	"errors"
	"math"
)

func finite(x float64) bool { return !math.IsNaN(x) && !math.IsInf(x, 0) }

func invalid(x []float64) bool {
	for _, v := range x {
		if !finite(v) {
			return true
		}
	}
	return false
}

// Normal is a scalar normal distribution with explicit location and scale.
type Normal struct{ Loc, Scale float64 }

func (n Normal) z(x float64) (float64, error) {
	if !finite(x) || !finite(n.Loc) || !finite(n.Scale) || n.Scale <= 0 {
		return 0, errors.New("scipy: expected finite normal parameters and positive scale")
	}
	delta := x - n.Loc
	if math.IsInf(delta, 0) {
		return x/n.Scale - n.Loc/n.Scale, nil
	}
	return delta / n.Scale, nil
}

// PDF returns the density of the normal distribution.
func (n Normal) PDF(x float64) (float64, error) {
	z, err := n.z(x)
	if err != nil {
		return 0, err
	}
	density := math.Exp(-z*z/2) / math.Sqrt(2*math.Pi) / n.Scale
	if !finite(density) {
		return 0, errors.New("scipy: normal density overflow")
	}
	return density, nil
}

// CDF returns the probability X <= x.
func (n Normal) CDF(x float64) (float64, error) {
	z, err := n.z(x)
	if err != nil {
		return 0, err
	}
	return math.Erfc(-z/math.Sqrt2) / 2, nil
}

// SF returns the direct survival probability X > x, avoiding cancellation.
func (n Normal) SF(x float64) (float64, error) {
	z, err := n.z(x)
	if err != nil {
		return 0, err
	}
	return math.Erfc(z/math.Sqrt2) / 2, nil
}

// Erf computes the scalar error function.
func Erf(x float64) float64 { return math.Erf(x) }

// Erfc computes the scalar complementary error function.
func Erfc(x float64) float64 { return math.Erfc(x) }

// ZScore returns one-dimensional standardized values, subtracting the sample mean
// and dividing by the standard deviation computed with df = n-ddof.
// Degenerate or nonfinite data return an error instead of NaN.
func ZScore(values []float64, ddof int) ([]float64, error) {
	if len(values) == 0 || ddof < 0 || ddof >= len(values) || invalid(values) {
		return nil, errors.New("scipy: invalid sample or degrees of freedom")
	}
	mean, m2 := 0.0, 0.0
	for i, x := range values {
		d := x - mean
		mean += d / float64(i+1)
		m2 += d * (x - mean)
	}
	sd := math.Sqrt(m2 / float64(len(values)-ddof))
	if sd <= 0 || !finite(sd) {
		return nil, errors.New("scipy: constant data or overflow")
	}
	result := make([]float64, len(values))
	for i, x := range values {
		result[i] = (x - mean) / sd
		if !finite(result[i]) {
			return nil, errors.New("scipy: numeric overflow")
		}
	}
	return result, nil
}

func checkSamples(y, x []float64, dx float64) error {
	if invalid(y) || invalid(x) || !finite(dx) {
		return errors.New("scipy: finite samples and spacing required")
	}
	if x != nil && len(x) != len(y) {
		return errors.New("scipy: x and y lengths differ")
	}
	return nil
}
func term(y, x []float64, dx float64, i int) float64 {
	if x != nil {
		dx = x[i] - x[i-1]
	}
	return (y[i-1] + y[i]) * dx / 2
}

// Trapezoid integrates sampled y values in their original order. Pass nil x to use dx.
func Trapezoid(y, x []float64, dx float64) (float64, error) {
	if err := checkSamples(y, x, dx); err != nil {
		return 0, err
	}
	sum := 0.0
	for i := 1; i < len(y); i++ {
		sum += term(y, x, dx, i)
		if !finite(sum) {
			return 0, errors.New("scipy: numeric overflow")
		}
	}
	return sum, nil
}

// CumulativeTrapezoid provides cumulative integrals; initialZero prepends a zero.
func CumulativeTrapezoid(y, x []float64, dx float64, initialZero bool) ([]float64, error) {
	if err := checkSamples(y, x, dx); err != nil {
		return nil, err
	}
	if len(y) == 0 {
		return nil, errors.New("scipy: at least one sample required")
	}
	result := make([]float64, 0, len(y))
	if initialZero {
		result = append(result, 0)
	}
	sum := 0.0
	for i := 1; i < len(y); i++ {
		sum += term(y, x, dx, i)
		if !finite(sum) {
			return nil, errors.New("scipy: numeric overflow")
		}
		result = append(result, sum)
	}
	return result, nil
}
