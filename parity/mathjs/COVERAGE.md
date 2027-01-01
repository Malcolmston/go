# Measured coverage

Oracle: mathjs@15.3.0. Scope:

- Finite scalar Add, Subtract, Multiply, Divide, Pow, Mod, Sqrt, Round; integer GCD, LCM, Factorial and Combinations.
- Vector Sum, Mean, Dot, Cross and Euclidean Norm; matrix Transpose, MatrixAdd, MatrixMultiply, Determinant.

- Additional finite scalar Abs, Sign, Ceil, Floor, Fix, Sin, Cos, Tan, Exp, Log, Log10, Cbrt, Asin, Acos and Atan; vector Min, Max, Median, Prod, Variance and Std (sample normalization).

Cases: 238. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
