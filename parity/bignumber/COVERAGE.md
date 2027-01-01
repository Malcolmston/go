# Measured coverage

Oracle: bignumber.js@11.2.0. Scope:

- `New(string)`, immutable exact `Plus`, `Minus`, `Times`, `Cmp`, `Equal`, `Abs`, `Neg`, `Modulo`, bounded integer `Pow`.
- Explicit `Div`, `Round`, `ToFixed` with Down, HalfUp, HalfEven, Up rounding. Decimal `Shift` powers of ten.

Cases: 245. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
