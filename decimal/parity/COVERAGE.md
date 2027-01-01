# Upstream coverage

Pinned oracle: decimal.js@10.6.0. Every case in cases.json is executed against
the installed npm release and the compiled Go command. The normalized
observable is a decimal string, boolean, numeric comparison or error
category; the case results report match, mismatch or a documented deviation.

| Upstream | Go |
|---|---|
| constructor, toString | New, String |
| plus, minus, times, div | Plus, Minus, Times, Div |
| cmp, eq | Cmp, Equal |
| abs, neg, isZero, isNegative | Abs, Neg, IsZero, IsNegative |
| toFixed, toDecimalPlaces, toSignificantDigits | corresponding Go methods |
| clone({precision,rounding}) | NewContext, Context.New |

All nine rounding modes and representative configurable significant digit
precisions are included. Division by zero is a declared finite-only
deviation; unexpected failures cause a nonzero parity exit code. Text
marshaling and Go errors are tested separately. Functions outside the API
table are not covered.
