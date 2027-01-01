# decimal

Install: `go get github.com/malcolmston/decimal@v0.1.0`.

An original, standard-library-only Go implementation of the finite decimal
arithmetic surface of [decimal.js](https://github.com/MikeMcl/decimal.js).
The initial implementation preserves constructor accuracy and rounds arithmetic
to a configurable significant-digit precision.

```go
import "github.com/malcolmston/decimal"

a, err := decimal.New("0.1")
if err != nil { return err }
b, err := decimal.New("0.2")
if err != nil { return err }
fmt.Println(a.Plus(b)) // 0.3
```

Create a context with `decimal.NewContext(34, decimal.RoundHalfEven)`. Values
are immutable, and the left operand's context determines arithmetic rounding.
The default context uses 20 significant digits, round-half-up. Use string
inputs to preserve precision rather than converting binary floating-point
values.

API: `New`, `Context.New`, `Plus`, `Minus`, `Times`, `Div`, `Cmp`,
`Equal`, `IsZero`, `IsNegative`, `Abs`, `Neg`, `ToFixed`,
`ToDecimalPlaces`, `ToSignificantDigits`, `String`, text marshaling.
The nine standard decimal.js rounding modes are supported.

```sh
go test -race ./...
go vet ./...
go run ./examples/basic
cd parity && npm ci && npm run parity
```

The harness measures fresh outputs of real `decimal.js@10.6.0` against the
compiled Go implementation. The report includes only its checked-in corpus;
see API-DEVIATIONS.md for finite-value bounds and unsupported features.
