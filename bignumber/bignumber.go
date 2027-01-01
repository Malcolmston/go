// Package bignumber implements immutable finite decimal arithmetic.
package bignumber

import (
	"fmt"
	"math/big"
	"regexp"
	"strconv"
	"strings"
)

var pattern = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)

// Decimal is an immutable finite decimal with a useful zero value.
type Decimal struct{ r *big.Rat }

func (d Decimal) rat() *big.Rat {
	if d.r == nil {
		return new(big.Rat)
	}
	return new(big.Rat).Set(d.r)
}
func pow10(n int) *big.Int { return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(n)), nil) }

// New accepts signed decimal and scientific notation strings.
func New(s string) (Decimal, error) {
	if len(s) > 4096 || !pattern.MatchString(s) {
		return Decimal{}, fmt.Errorf("invalid decimal")
	}
	if i := strings.IndexAny(s, "eE"); i >= 0 {
		n, e := strconv.Atoi(s[i+1:])
		if e != nil || n < -1000 || n > 1000 {
			return Decimal{}, fmt.Errorf("exponent out of range")
		}
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		return Decimal{}, fmt.Errorf("invalid decimal")
	}
	return Decimal{r}, nil
}
func (d Decimal) Plus(x Decimal) Decimal  { return Decimal{d.rat().Add(d.rat(), x.rat())} }
func (d Decimal) Minus(x Decimal) Decimal { return Decimal{d.rat().Sub(d.rat(), x.rat())} }
func (d Decimal) Times(x Decimal) Decimal { return Decimal{d.rat().Mul(d.rat(), x.rat())} }
func (d Decimal) Abs() Decimal            { return Decimal{d.rat().Abs(d.rat())} }
func (d Decimal) Neg() Decimal            { return Decimal{d.rat().Neg(d.rat())} }
func (d Decimal) Cmp(x Decimal) int       { return d.rat().Cmp(x.rat()) }
func (d Decimal) Equal(x Decimal) bool    { return d.Cmp(x) == 0 }

// Rounding supports the four finite decimal rounding modes shared by these APIs.
type Rounding int

const (
	Down Rounding = iota
	HalfUp
	HalfEven
	Up
)

func round(r *big.Rat, dp int, mode Rounding) (Decimal, error) {
	if dp < 0 || dp > 1000 || mode < Down || mode > Up {
		return Decimal{}, fmt.Errorf("invalid rounding")
	}
	q := new(big.Int)
	rem := new(big.Int)
	den := r.Denom()
	scaled := new(big.Int).Mul(r.Num(), pow10(dp))
	q.QuoRem(scaled, den, rem)
	twice := new(big.Int).Abs(rem)
	twice.Lsh(twice, 1)
	cmp := twice.Cmp(den)
	incr := rem.Sign() != 0 && (mode == Up || mode == HalfUp && cmp >= 0 || mode == HalfEven && (cmp > 0 || cmp == 0 && q.Bit(0) == 1))
	if incr {
		q.Add(q, big.NewInt(int64(r.Sign())))
	}
	return Decimal{new(big.Rat).SetFrac(q, pow10(dp))}, nil
}

// Div divides and rounds to the given decimal places.
func (d Decimal) Div(x Decimal, dp int, mode Rounding) (Decimal, error) {
	if x.rat().Sign() == 0 {
		return Decimal{}, fmt.Errorf("division by zero")
	}
	return round(new(big.Rat).Quo(d.rat(), x.rat()), dp, mode)
}

// Round rounds to the requested number of decimal places.
func (d Decimal) Round(dp int, mode Rounding) (Decimal, error) { return round(d.rat(), dp, mode) }

// ToFixed returns fixed decimal places, including trailing zeroes.
func (d Decimal) ToFixed(dp int, mode Rounding) (string, error) {
	x, e := round(d.rat(), dp, mode)
	if e != nil {
		return "", e
	}
	s := x.rat().FloatString(dp)
	if x.rat().Sign() == 0 && d.rat().Sign() < 0 {
		s = "-" + s
	}
	return s, nil
}
func (d Decimal) Pow(n int) (Decimal, error) {
	if n < -100 || n > 100 {
		return Decimal{}, fmt.Errorf("exponent out of range")
	}
	r := d.rat()
	if n < 0 {
		if r.Sign() == 0 {
			return Decimal{}, fmt.Errorf("zero power")
		}
		r.Inv(r)
		n = -n
		e := big.NewInt(int64(n))
		return round(new(big.Rat).SetFrac(new(big.Int).Exp(r.Num(), e, nil), new(big.Int).Exp(r.Denom(), e, nil)), 20, HalfUp)
	}
	e := big.NewInt(int64(n))
	return Decimal{new(big.Rat).SetFrac(new(big.Int).Exp(r.Num(), e, nil), new(big.Int).Exp(r.Denom(), e, nil))}, nil
}
func (d Decimal) Modulo(x Decimal) (Decimal, error) {
	if x.rat().Sign() == 0 {
		return Decimal{}, fmt.Errorf("division by zero")
	}
	q := new(big.Rat).Quo(d.rat(), x.rat())
	i := new(big.Int).Quo(q.Num(), q.Denom())
	return d.Minus(x.Times(Decimal{new(big.Rat).SetInt(i)})), nil
}
func (d Decimal) Shift(n int) (Decimal, error) {
	if n < -1000 || n > 1000 {
		return Decimal{}, fmt.Errorf("shift out of bounds")
	}
	if n < 0 {
		return Decimal{new(big.Rat).Quo(d.rat(), new(big.Rat).SetInt(pow10(-n)))}, nil
	}
	return Decimal{new(big.Rat).Mul(d.rat(), new(big.Rat).SetInt(pow10(n)))}, nil
}

// String returns exact decimal text, with scientific notation for exponents <= -7 or >= 21.
func (d Decimal) String() string {
	r := d.rat()
	if r.Sign() == 0 {
		return "0"
	}
	den := new(big.Int).Set(r.Denom())
	c2, c5 := 0, 0
	for den.Bit(0) == 0 {
		den.Rsh(den, 1)
		c2++
	}
	five := big.NewInt(5)
	q, rem := new(big.Int), new(big.Int)
	for {
		q.QuoRem(den, five, rem)
		if rem.Sign() != 0 {
			break
		}
		den.Set(q)
		c5++
	}
	places := c2
	if c5 > places {
		places = c5
	}
	if den.Cmp(big.NewInt(1)) != 0 {
		places = 20
	}
	s := r.FloatString(places)
	if strings.Contains(s, ".") {
		s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	}
	neg := ""
	if strings.HasPrefix(s, "-") {
		neg = "-"
		s = s[1:]
	}
	parts := strings.SplitN(s, ".", 2)
	digits := parts[0]
	point := len(digits)
	if len(parts) == 2 {
		digits += parts[1]
	}
	first := strings.IndexFunc(digits, func(r rune) bool { return r != '0' })
	if first < 0 {
		return "0"
	}
	exp := point - first - 1
	if exp >= 21 || exp <= -7 {
		mant := strings.TrimRight(digits[first:], "0")
		if len(mant) > 1 {
			mant = mant[:1] + "." + mant[1:]
		}
		es := strconv.Itoa(exp)
		if exp >= 0 {
			es = "+" + es
		}
		return neg + mant + "e" + es
	}
	return neg + s
}
