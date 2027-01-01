# Measured coverage

Oracle: simple-statistics@8.0.1. Scope:

- Descriptive statistics: Sum, Product, Mean, Min, Max, Median, Quantile, population and sample variance and standard deviation, mean/median absolute deviation.
- Positive means (harmonic/geometric), RMS, sample covariance/correlation, and linear regression.

Cases: 179. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.

Mean absolute deviation uses a composition of upstream mean with absolute differences, since no standalone function is exported.
