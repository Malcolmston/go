package randommatrix

import (
	"math"
	"testing"
)

func TestMarchenkoPasturBoundaryAndCriticalRatio(t *testing.T) {
	for _, c := range []float64{0.5, 1, 2} {
		lo, hi := MarchenkoPasturSupport(c, 1)
		for _, x := range []float64{lo, hi} {
			if got := MarchenkoPasturDensity(x, c, 1); got != 0 {
				t.Errorf("density at boundary %v (c=%v) = %v; want 0", x, c, got)
			}
		}
		if got := MarchenkoPasturCDF(hi, c, 1); got != 1 {
			t.Errorf("CDF at upper edge c=%v = %v; want 1", c, got)
		}
		if got := MarchenkoPasturCDF(hi+1, c, 1); got != 1 {
			t.Errorf("CDF beyond upper edge c=%v = %v; want 1", c, got)
		}
	}
	// For c=1 and sigma2=1, x=1 corresponds to theta=pi/6 after
	// substituting x=4 sin^2(theta) into the density integral.
	want := 1.0/3.0 + math.Sqrt(3)/(2*math.Pi)
	if got := MarchenkoPasturCDF(1, 1, 1); math.Abs(got-want) > 1e-8 || math.IsNaN(got) {
		t.Errorf("critical-ratio CDF = %v; want %v", got, want)
	}
	if !math.IsNaN(MarchenkoPasturCDF(1, -1, 1)) {
		t.Error("negative aspect ratio must return NaN")
	}
}
