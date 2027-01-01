# Measured coverage

Oracle: mathjs@15.3.0. Scope:

- Finite scalar Add, Subtract, Multiply, Divide, Pow, Mod, Sqrt, Round; integer GCD, LCM, Factorial and Combinations.
- Vector Sum, Mean, Dot, Cross and Euclidean Norm; matrix Transpose, MatrixAdd, MatrixMultiply, Determinant.

Cases: 124. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
