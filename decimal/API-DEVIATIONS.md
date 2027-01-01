# API deviations from decimal.js@10.6.0

- The initial package supports finite base-ten decimal values only. NaN,
  Infinity, signed zero preservation, radix-prefixed literals and numeric
  separators are not implemented. Division by zero returns an error instead
  of Infinity or NaN (measured declared deviation).
- Constructors accept strings; arithmetic accepts another Decimal rather
  than any arbitrary JS-compatible input. Errors are returned from Go APIs.
- Contexts are immutable values, not a global mutable constructor
  configuration. Arithmetic uses the receiver's context.
- A context allows precision 1–1000, constructor exponents within ±10000,
  input mantissas of at most 10000 digits, and fixed decimal places 0–10000.
  The implementation uses big integers/rationals and is not intended for
  unbounded computations of enormous powers.
- String formatting uses upstream's default scientific-notation thresholds
  (-7 and 21). Custom exponent bounds and thresholds are not implemented.
- Exponentiation, modulo, transcendental functions, logarithms, trigonometry,
  radix conversions and random number generation are outside this release.
- The finite measured corpus is not exhaustive conformance.
