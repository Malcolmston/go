# Measured coverage

Oracle: big.js@7.0.1. Scope:

- `New(string)`, immutable exact `Plus`, `Minus`, `Times`, `Cmp`, `Equal`, `Abs`, `Neg`, `Modulo`, bounded integer `Pow`.
- Explicit `Div`, `Round`, `ToFixed` with Down, HalfUp, HalfEven, Up rounding. Scientific notation text.

Cases: 236. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
