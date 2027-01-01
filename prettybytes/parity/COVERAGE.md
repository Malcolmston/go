# Measured coverage

Oracle: pretty-bytes@7.2.0. Scope:

- `Format(value float64, Options) (string,error)`: three-significant-digit SI/IEC sizes, signed values, and bit units.

Cases: 68. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
