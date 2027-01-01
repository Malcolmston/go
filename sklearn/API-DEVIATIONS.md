# API deviations — scikit-learn 1.8.0

- StandardScaler accepts rectangular finite dense float64 matrices only. Sparse matrices, sample weights, missing/NaN handling, partial_fit, pipelines and feature-name metadata are not implemented.
- Constructors take explicit boolean options; Fit returns a Go error rather than estimator self. Fitted statistics are exposed by defensive-copy methods.
- LinearRegression supports only one numeric feature and one numeric target, with optional intercept. Multifeature least squares, positive constraints, weights, sparse inputs, model serialization, and generalized solver behavior are not available.
- Score uses the finite constant-target R² convention of the upstream default. Go returns an error rather than NaN when scoring fewer than two observations; the harness measures this explicit deviation.
- Numerical overflow and nonfinite inputs are rejected, and finite arithmetic rounding can differ in extreme cases.
- The port is not an implementation of all scikit-learn. Other models, clustering, metrics and preprocessing are outside this initial scope.
