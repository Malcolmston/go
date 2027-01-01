# API deviations — SciPy 1.17.0

- Normal is a Go scalar type with mandatory location/positive scale rather than SciPy's frozen/non-frozen distribution interface. Invalid scale returns a Go error, not upstream NaN.
- ZScore handles one-dimensional, nonempty finite slices and integer ddof in [0, n). It rejects constant samples (rather than returning NaNs), negative ddof, and empty input. Axis, multidimensional arrays, masked arrays and NaN policies are not implemented.
- Trapezoid and CumulativeTrapezoid operate on one-dimensional slices of equal x/y length when explicit coordinates are supplied. Only a zero initial cumulative value or none is supported. Nonfinite/overflowing data return errors instead of propagating nonfinite results.
- Erf and Erfc delegate to Go's standard math library; bitwise equivalence is not claimed.
- Floating point results use float64 and tested tolerances, not arbitrary precision. Extreme numerical ranges may cause explicit overflow errors or different rounding.
- Other SciPy distributions, solvers, optimization, interpolation, sparse matrices, FFT and BLAS/LAPACK facilities are **not implemented**.

The live parity report excludes six explicit deviations (three invalid-normal-scale cases and three zscore domain cases); the rest of the small measured corpus is not a statement of complete upstream support.
