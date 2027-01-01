# Measured coverage

Oracle: fraction.js@5.3.4. Scope:

- `New(string)` and `From(n,d)`: exact rational construction.
- Immutable `Add`, `Sub`, `Mul`, `Div`, `Inverse`, `Pow` (integer exponent), `Abs`, `Neg`, `Cmp`, `Equals`, `ToFraction`, `Float64`.

Cases: 75. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
