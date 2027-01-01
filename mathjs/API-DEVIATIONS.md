# Scoped initial release

Finite real-number subset; no parser/evaluator, complex numbers, units, symbolic differentiation, sparse matrices, arbitrary precision, or generalized broadcasting. Factorial and combination arguments bounded to 170, matrices to 256×256, and rounding to 12 places. Non-finite or unsupported results are errors.

The expanded scalar operations accept finite real inputs and results only. Vector statistics operate on nonempty one-dimensional finite arrays; Variance and Std use the upstream default sample normalization, not alternate requested normalizations or axis reductions.
