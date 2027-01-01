// Package sklearn offers a small, dense-data subset of scikit-learn estimators.
package sklearn

import (
	"errors"
	"math"
)

func finite(v float64) bool { return !math.IsInf(v, 0) && !math.IsNaN(v) }
func matrixShape(x [][]float64) (int, error) {
	if len(x) == 0 || len(x[0]) == 0 {
		return 0, errors.New("sklearn: expected nonempty dense matrix")
	}
	cols := len(x[0])
	for _, row := range x {
		if len(row) != cols {
			return 0, errors.New("sklearn: ragged matrix")
		}
		for _, v := range row {
			if !finite(v) {
				return 0, errors.New("sklearn: nonfinite feature")
			}
		}
	}
	return cols, nil
}
func copySlice(v []float64) []float64 {
	if v == nil {
		return nil
	}
	return append([]float64{}, v...)
}

// StandardScaler estimates per-feature population mean and variance.
type StandardScaler struct {
	withMean, withStd     bool
	fitted                bool
	features              int
	mean, variance, scale []float64
}

// NewStandardScaler configures centering and scaling independently.
func NewStandardScaler(withMean, withStd bool) *StandardScaler {
	return &StandardScaler{withMean: withMean, withStd: withStd}
}

// Fit fits feature statistics. An invalid fit leaves the current estimator unchanged.
func (s *StandardScaler) Fit(x [][]float64) error {
	if s == nil {
		return errors.New("sklearn: nil estimator")
	}
	n, err := matrixShape(x)
	if err != nil {
		return err
	}
	var means, vars, scales []float64
	if s.withMean || s.withStd {
		means = make([]float64, n)
		m2 := make([]float64, n)
		for i, row := range x {
			for j, v := range row {
				d := v - means[j]
				means[j] += d / float64(i+1)
				m2[j] += d * (v - means[j])
			}
		}
		if s.withStd {
			vars = make([]float64, n)
			scales = make([]float64, n)
			const eps = 2.220446049250313e-16
			for j := range n {
				vars[j] = m2[j] / float64(len(x))
				if !finite(vars[j]) || vars[j] < 0 {
					return errors.New("sklearn: variance overflow")
				}
				// Numerical near-constant threshold from the floating-point bound,
				// preserving fit for exactly constant columns.
				m := float64(len(x)) * means[j] * eps
				bound := float64(len(x))*eps*vars[j] + m*m
				if vars[j] <= bound {
					scales[j] = 1
				} else {
					scales[j] = math.Sqrt(vars[j])
				}
			}
		}
		for _, v := range means {
			if !finite(v) {
				return errors.New("sklearn: mean overflow")
			}
		}
	}
	s.features, s.mean, s.variance, s.scale, s.fitted = n, means, vars, scales, true
	return nil
}

// Mean returns a defensive copy of the fitted feature means, or nil if disabled.
func (s *StandardScaler) Mean() []float64 {
	if s == nil {
		return nil
	}
	return copySlice(s.mean)
}

// Variance returns a defensive copy of the fitted population variances.
func (s *StandardScaler) Variance() []float64 {
	if s == nil {
		return nil
	}
	return copySlice(s.variance)
}

// Scale returns a defensive copy of the fitted scaling factors.
func (s *StandardScaler) Scale() []float64 {
	if s == nil {
		return nil
	}
	return copySlice(s.scale)
}
func (s *StandardScaler) transform(x [][]float64, inverse bool) ([][]float64, error) {
	if s == nil || !s.fitted {
		return nil, errors.New("sklearn: estimator is not fitted")
	}
	n, err := matrixShape(x)
	if err != nil {
		return nil, err
	}
	if n != s.features {
		return nil, errors.New("sklearn: feature count mismatch")
	}
	out := make([][]float64, len(x))
	for i, row := range x {
		out[i] = make([]float64, n)
		for j, v := range row {
			if inverse {
				if s.withStd {
					v *= s.scale[j]
				}
				if s.withMean {
					v += s.mean[j]
				}
			} else {
				if s.withMean {
					v -= s.mean[j]
				}
				if s.withStd {
					v /= s.scale[j]
				}
			}
			if !finite(v) {
				return nil, errors.New("sklearn: transformed value overflow")
			}
			out[i][j] = v
		}
	}
	return out, nil
}

// Transform centers and/or scales according to the fitted statistics.
func (s *StandardScaler) Transform(x [][]float64) ([][]float64, error) { return s.transform(x, false) }

// InverseTransform reverses fitted centering and scaling.
func (s *StandardScaler) InverseTransform(x [][]float64) ([][]float64, error) {
	return s.transform(x, true)
}

// FitTransform fits the model and transforms the training matrix.
func (s *StandardScaler) FitTransform(x [][]float64) ([][]float64, error) {
	if err := s.Fit(x); err != nil {
		return nil, err
	}
	return s.Transform(x)
}

// LinearRegression implements ordinary least squares for a single numeric feature.
type LinearRegression struct {
	fitIntercept, fitted bool
	coef, intercept      float64
}

// NewLinearRegression creates a one-feature regression model.
func NewLinearRegression(fitIntercept bool) *LinearRegression {
	return &LinearRegression{fitIntercept: fitIntercept}
}
func vectorPair(x, y []float64) error {
	if len(x) == 0 || len(x) != len(y) {
		return errors.New("sklearn: inconsistent sample lengths")
	}
	for i, v := range x {
		if !finite(v) || !finite(y[i]) {
			return errors.New("sklearn: nonfinite sample")
		}
	}
	return nil
}

// Fit estimates slope and optional intercept. Input slices are not changed.
func (m *LinearRegression) Fit(x, y []float64) error {
	if m == nil {
		return errors.New("sklearn: nil estimator")
	}
	if err := vectorPair(x, y); err != nil {
		return err
	}
	var coef, intercept float64
	if m.fitIntercept {
		var mx, my, xx, xy float64
		for i, v := range x {
			dx, dy := v-mx, y[i]-my
			mx += dx / float64(i+1)
			my += dy / float64(i+1)
			xx += dx * (v - mx)
			xy += dx * (y[i] - my)
		}
		if !finite(xx) || !finite(xy) {
			return errors.New("sklearn: numeric overflow")
		}
		if xx != 0 {
			coef = xy / xx
		}
		intercept = my - coef*mx
	} else {
		var xx, xy float64
		for i, v := range x {
			xx += v * v
			xy += v * y[i]
		}
		if !finite(xx) || !finite(xy) {
			return errors.New("sklearn: numeric overflow")
		}
		if xx != 0 {
			coef = xy / xx
		}
	}
	if !finite(coef) || !finite(intercept) {
		return errors.New("sklearn: numeric overflow")
	}
	m.coef, m.intercept, m.fitted = coef, intercept, true
	return nil
}

// Coefficient returns the fitted slope.
func (m *LinearRegression) Coefficient() (float64, error) {
	if m == nil || !m.fitted {
		return 0, errors.New("sklearn: estimator is not fitted")
	}
	return m.coef, nil
}

// Intercept returns the fitted intercept.
func (m *LinearRegression) Intercept() (float64, error) {
	if m == nil || !m.fitted {
		return 0, errors.New("sklearn: estimator is not fitted")
	}
	return m.intercept, nil
}

// Predict predicts one target per feature value.
func (m *LinearRegression) Predict(x []float64) ([]float64, error) {
	if m == nil || !m.fitted {
		return nil, errors.New("sklearn: estimator is not fitted")
	}
	if len(x) == 0 {
		return nil, errors.New("sklearn: expected at least one sample")
	}
	result := make([]float64, len(x))
	for i, v := range x {
		result[i] = m.coef*v + m.intercept
		if !finite(v) || !finite(result[i]) {
			return nil, errors.New("sklearn: nonfinite prediction")
		}
	}
	return result, nil
}

// Score returns R² using sklearn's finite constant-target convention.
func (m *LinearRegression) Score(x, y []float64) (float64, error) {
	if err := vectorPair(x, y); err != nil {
		return 0, err
	}
	if len(y) < 2 {
		return 0, errors.New("sklearn: R² needs at least two samples")
	}
	pred, err := m.Predict(x)
	if err != nil {
		return 0, err
	}
	mean := 0.0
	for i, v := range y {
		mean += (v - mean) / float64(i+1)
	}
	numerator, denominator := 0.0, 0.0
	for i, v := range y {
		d := v - pred[i]
		numerator += d * d
		d = v - mean
		denominator += d * d
	}
	if !finite(numerator) || !finite(denominator) {
		return 0, errors.New("sklearn: score overflow")
	}
	if denominator == 0 {
		if numerator == 0 {
			return 1, nil
		}
		return 0, nil
	}
	return 1 - numerator/denominator, nil
}
