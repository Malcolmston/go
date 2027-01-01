// Package decimal implements finite, arbitrary-precision decimal arithmetic
// with significant-digit contexts inspired by decimal.js.
package decimal

import (
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strconv"
	"strings"
)

// Rounding describes how an exact value is rounded to a decimal boundary.
type Rounding int

const (
	RoundUp    Rounding = iota // away from zero
	RoundDown                  // toward zero
	RoundCeil                  // toward positive infinity
	RoundFloor                 // toward negative infinity
	RoundHalfUp
	RoundHalfDown
	RoundHalfEven
	RoundHalfCeil
	RoundHalfFloor
)

const maxInputDigits = 10000
const maxExponent = 10000
const maxPrecision = 1000

var (
	ErrInvalidNumber  = errors.New("invalid finite decimal number")
	ErrDivisionByZero = errors.New("division by zero is not finite")
	ErrRange          = errors.New("decimal precision, places or exponent out of supported range")
	decimalPattern    = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
)

// Context controls the significant digits retained by arithmetic and the
// rounding direction. Its zero value represents the default context.
type Context struct {
	Precision int
	Rounding  Rounding
}

// NewContext creates a checked context. The default is 20, RoundHalfUp.
func NewContext(precision int, mode Rounding) (Context, error) {
	if precision < 1 || precision > maxPrecision || mode < RoundUp || mode > RoundHalfFloor {
		return Context{}, ErrRange
	}
	return Context{Precision: precision, Rounding: mode}, nil
}

func (c Context) valid() (Context, error) {
	if c == (Context{}) {
		return Context{Precision: 20, Rounding: RoundHalfUp}, nil
	}
	return NewContext(c.Precision, c.Rounding)
}

// Decimal is immutable. Its zero value behaves as decimal zero.
type Decimal struct {
	rat     *big.Rat
	context Context
}

// New parses a finite base-ten string, retaining its full precision.
func New(text string) (Decimal, error) {
	return (Context{}).New(text)
}

// New parses a number with the specified arithmetic context.
func (c Context) New(text string) (Decimal, error) {
	ctx, err := c.valid()
	if err != nil {
		return Decimal{}, err
	}
	if len(text) > maxInputDigits+32 || !decimalPattern.MatchString(text) {
		return Decimal{}, ErrInvalidNumber
	}
	mantissa := text
	if i := strings.IndexAny(text, "eE"); i >= 0 {
		exponent, err := strconv.Atoi(text[i+1:])
		if err != nil || exponent < -maxExponent || exponent > maxExponent {
			return Decimal{}, ErrRange
		}
		mantissa = text[:i]
	}
	digits := len(strings.TrimPrefix(strings.TrimPrefix(mantissa, "+"), "-"))
	if strings.Contains(mantissa, ".") {
		digits--
	}
	if digits > maxInputDigits {
		return Decimal{}, ErrRange
	}
	value, ok := new(big.Rat).SetString(text)
	if !ok {
		return Decimal{}, ErrInvalidNumber
	}
	return Decimal{rat: value, context: ctx}, nil
}

func (d Decimal) val() *big.Rat {
	if d.rat == nil {
		return new(big.Rat)
	}
	return d.rat
}

func (d Decimal) ctx() Context {
	c, _ := d.context.valid()
	return c
}

func pow10(n int) *big.Int {
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(n)), nil)
}

// order returns the base-10 exponent of the leading non-zero digit.
func order(value *big.Rat) int {
	if value.Sign() == 0 {
		return 0
	}
	n := new(big.Int).Abs(value.Num())
	d := value.Denom()
	k := len(n.String()) - len(d.String())
	if k >= 0 {
		if n.Cmp(new(big.Int).Mul(d, pow10(k))) < 0 {
			k--
		}
	} else if new(big.Int).Mul(n, pow10(-k)).Cmp(d) < 0 {
		k--
	}
	return k
}

// roundedInteger rounds the value times 10^places and returns an integer.
func roundedInteger(value *big.Rat, places int, mode Rounding) *big.Int {
	n := new(big.Int).Abs(value.Num())
	d := new(big.Int).Set(value.Denom())
	if places >= 0 {
		n.Mul(n, pow10(places))
	} else {
		d.Mul(d, pow10(-places))
	}
	q, rem := new(big.Int), new(big.Int)
	q.QuoRem(n, d, rem)
	inc := false
	if rem.Sign() != 0 {
		switch mode {
		case RoundUp:
			inc = true
		case RoundDown:
		case RoundCeil:
			inc = value.Sign() > 0
		case RoundFloor:
			inc = value.Sign() < 0
		default:
			cmp := new(big.Int).Lsh(rem, 1).Cmp(d)
			if cmp > 0 {
				inc = true
			} else if cmp == 0 {
				switch mode {
				case RoundHalfUp:
					inc = true
				case RoundHalfEven:
					inc = q.Bit(0) == 1
				case RoundHalfCeil:
					inc = value.Sign() > 0
				case RoundHalfFloor:
					inc = value.Sign() < 0
				}
			}
		}
	}
	if inc {
		q.Add(q, big.NewInt(1))
	}
	if value.Sign() < 0 {
		q.Neg(q)
	}
	return q
}

func rounded(value *big.Rat, places int, mode Rounding) *big.Rat {
	q := roundedInteger(value, places, mode)
	if places >= 0 {
		return new(big.Rat).SetFrac(q, pow10(places))
	}
	return new(big.Rat).SetInt(q.Mul(q, pow10(-places)))
}
func significant(value *big.Rat, precision int, mode Rounding) *big.Rat {
	if value.Sign() == 0 {
		return new(big.Rat)
	}
	return rounded(value, precision-1-order(value), mode)
}
func (d Decimal) arithmetic(v *big.Rat) Decimal {
	ctx := d.ctx()
	return Decimal{rat: significant(v, ctx.Precision, ctx.Rounding), context: ctx}
}

// Plus returns the rounded sum.
func (d Decimal) Plus(other Decimal) Decimal {
	return d.arithmetic(new(big.Rat).Add(d.val(), other.val()))
}

// Minus returns the rounded difference.
func (d Decimal) Minus(other Decimal) Decimal {
	return d.arithmetic(new(big.Rat).Sub(d.val(), other.val()))
}

// Times returns the rounded product.
func (d Decimal) Times(other Decimal) Decimal {
	return d.arithmetic(new(big.Rat).Mul(d.val(), other.val()))
}

// Div returns the rounded quotient, or ErrDivisionByZero.
func (d Decimal) Div(other Decimal) (Decimal, error) {
	if other.val().Sign() == 0 {
		return Decimal{}, ErrDivisionByZero
	}
	return d.arithmetic(new(big.Rat).Quo(d.val(), other.val())), nil
}

// Cmp compares two finite decimals.
func (d Decimal) Cmp(other Decimal) int { return d.val().Cmp(other.val()) }

// Equal reports exact numerical equality.
func (d Decimal) Equal(other Decimal) bool { return d.Cmp(other) == 0 }

// IsZero reports whether this decimal equals zero.
func (d Decimal) IsZero() bool { return d.val().Sign() == 0 }

// IsNegative reports whether this decimal is negative, excluding signed zero.
func (d Decimal) IsNegative() bool { return d.val().Sign() < 0 }

// Abs returns the exact nonnegative magnitude.
func (d Decimal) Abs() Decimal { return Decimal{rat: new(big.Rat).Abs(d.val()), context: d.ctx()} }

// Neg returns the exact additive inverse.
func (d Decimal) Neg() Decimal { return Decimal{rat: new(big.Rat).Neg(d.val()), context: d.ctx()} }

func modes(d Decimal, m []Rounding) (Rounding, error) {
	if len(m) == 0 {
		return d.ctx().Rounding, nil
	}
	if len(m) > 1 || m[0] < RoundUp || m[0] > RoundHalfFloor {
		return 0, ErrRange
	}
	return m[0], nil
}

// ToDecimalPlaces rounds this value to at most places decimal places.
func (d Decimal) ToDecimalPlaces(places int, mode ...Rounding) (Decimal, error) {
	if places < 0 || places > maxExponent {
		return Decimal{}, ErrRange
	}
	m, err := modes(d, mode)
	if err != nil {
		return Decimal{}, err
	}
	return Decimal{rat: rounded(d.val(), places, m), context: d.ctx()}, nil
}

// ToSignificantDigits rounds this value to the supplied significant digits.
func (d Decimal) ToSignificantDigits(digits int, mode ...Rounding) (Decimal, error) {
	if digits < 1 || digits > maxPrecision {
		return Decimal{}, ErrRange
	}
	m, err := modes(d, mode)
	if err != nil {
		return Decimal{}, err
	}
	return Decimal{rat: significant(d.val(), digits, m), context: d.ctx()}, nil
}

// ToFixed formats this value with exactly places decimal places. Trailing
// zeros are preserved and scientific notation is never used.
func (d Decimal) ToFixed(places int, mode ...Rounding) (string, error) {
	if places < 0 || places > maxExponent {
		return "", ErrRange
	}
	m, err := modes(d, mode)
	if err != nil {
		return "", err
	}
	q := roundedInteger(d.val(), places, m)
	digits := new(big.Int).Abs(q).String()
	sign := ""
	if d.IsNegative() {
		sign = "-"
	}
	if places == 0 {
		return sign + digits, nil
	}
	if len(digits) <= places {
		digits = strings.Repeat("0", places+1-len(digits)) + digits
	}
	cut := len(digits) - places
	return sign + digits[:cut] + "." + digits[cut:], nil
}

// coefficient returns the exact normalized base-ten coefficient and exponent
// of a finite decimal represented as coefficient*10^exponent.
func coefficient(r *big.Rat) (string, int) {
	if r.Sign() == 0 {
		return "0", 0
	}
	// The denominator divides a power of 10 by construction. Factor out
	// powers of two and five, then multiply numerator by missing factors.
	den := new(big.Int).Set(r.Denom())
	twoCount := int(den.TrailingZeroBits())
	den.Rsh(den, uint(twoCount))
	fiveCount := 0
	five := big.NewInt(5)
	for den.Cmp(big.NewInt(1)) > 0 {
		q, rem := new(big.Int), new(big.Int)
		q.QuoRem(den, five, rem)
		if rem.Sign() != 0 {
			break
		}
		den = q
		fiveCount++
	}
	scale := max(twoCount, fiveCount)
	num := new(big.Int).Abs(r.Num())
	if n := scale - twoCount; n > 0 {
		num.Lsh(num, uint(n))
	}
	if n := scale - fiveCount; n > 0 {
		num.Mul(num, new(big.Int).Exp(big.NewInt(5), big.NewInt(int64(n)), nil))
	}
	digits := num.String()
	trimmed := strings.TrimRight(digits, "0")
	return trimmed, -scale + len(digits) - len(trimmed)
}

// String returns normalized decimal.js-style decimal or scientific notation,
// using the default upstream thresholds -7 and 21.
func (d Decimal) String() string {
	value := d.val()
	if value.Sign() == 0 {
		return "0"
	}
	digits, exponent := coefficient(value)
	leading := len(digits) + exponent - 1
	sign := ""
	if value.Sign() < 0 {
		sign = "-"
	}
	if leading <= -7 || leading >= 21 {
		mantissa := digits[:1]
		if len(digits) > 1 {
			mantissa += "." + digits[1:]
		}
		e := strconv.Itoa(leading)
		if leading >= 0 {
			e = "+" + e
		}
		return sign + mantissa + "e" + e
	}
	cut := len(digits) + exponent
	if cut <= 0 {
		return sign + "0." + strings.Repeat("0", -cut) + digits
	}
	if cut >= len(digits) {
		return sign + digits + strings.Repeat("0", cut-len(digits))
	}
	return sign + digits[:cut] + "." + digits[cut:]
}

// MarshalText emits the canonical decimal string.
func (d Decimal) MarshalText() ([]byte, error) { return []byte(d.String()), nil }

// UnmarshalText parses a finite decimal into this value.
func (d *Decimal) UnmarshalText(text []byte) error {
	if d == nil {
		return fmt.Errorf("nil Decimal receiver")
	}
	value, err := d.ctx().New(string(text))
	if err == nil {
		*d = value
	}
	return err
}
