// Package fractionjs implements exact finite rational arithmetic.
package fractionjs

import (
	"fmt"
	"math/big"
	"regexp"
	"strings"
)

var inputPattern = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+|[0-9]+/[+-]?[0-9]+)$`)

// Fraction is an immutable exact rational number. Its zero value is zero.
type Fraction struct{ r *big.Rat }

func (f Fraction) rat() *big.Rat {
	if f.r == nil {
		return new(big.Rat)
	}
	return new(big.Rat).Set(f.r)
}

// New parses an integer, finite decimal or fraction.
func New(value string) (Fraction, error) {
	s := strings.TrimSpace(value)
	if len(s) > 4096 || !inputPattern.MatchString(s) {
		return Fraction{}, fmt.Errorf("invalid fraction")
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		return Fraction{}, fmt.Errorf("invalid fraction")
	}
	return Fraction{r}, nil
}

// From constructs a rational from signed numerator and denominator.
func From(n, d int64) (Fraction, error) {
	if d == 0 {
		return Fraction{}, fmt.Errorf("zero denominator")
	}
	return Fraction{new(big.Rat).SetFrac(big.NewInt(n), big.NewInt(d))}, nil
}
func (f Fraction) Add(x Fraction) Fraction { return Fraction{new(big.Rat).Add(f.rat(), x.rat())} }
func (f Fraction) Sub(x Fraction) Fraction { return Fraction{new(big.Rat).Sub(f.rat(), x.rat())} }
func (f Fraction) Mul(x Fraction) Fraction { return Fraction{new(big.Rat).Mul(f.rat(), x.rat())} }
func (f Fraction) Div(x Fraction) (Fraction, error) {
	if x.rat().Sign() == 0 {
		return Fraction{}, fmt.Errorf("division by zero")
	}
	return Fraction{new(big.Rat).Quo(f.rat(), x.rat())}, nil
}
func (f Fraction) Neg() Fraction { return Fraction{f.rat().Neg(f.rat())} }
func (f Fraction) Abs() Fraction { return Fraction{f.rat().Abs(f.rat())} }
func (f Fraction) Inverse() (Fraction, error) {
	if f.rat().Sign() == 0 {
		return Fraction{}, fmt.Errorf("zero inverse")
	}
	return Fraction{f.rat().Inv(f.rat())}, nil
}
func (f Fraction) Cmp(x Fraction) int     { return f.rat().Cmp(x.rat()) }
func (f Fraction) Equals(x Fraction) bool { return f.Cmp(x) == 0 }
func (f Fraction) Pow(exponent int) (Fraction, error) {
	if exponent < -1024 || exponent > 1024 {
		return Fraction{}, fmt.Errorf("exponent out of range")
	}
	r := f.rat()
	if exponent < 0 {
		if r.Sign() == 0 {
			return Fraction{}, fmt.Errorf("zero inverse")
		}
		r.Inv(r)
		exponent = -exponent
	}
	e := big.NewInt(int64(exponent))
	return Fraction{new(big.Rat).SetFrac(new(big.Int).Exp(r.Num(), e, nil), new(big.Int).Exp(r.Denom(), e, nil))}, nil
}
func (f Fraction) ToFraction() string {
	r := f.rat()
	if r.IsInt() {
		return r.Num().String()
	}
	return r.RatString()
}
func (f Fraction) String() string   { return f.ToFraction() }
func (f Fraction) Float64() float64 { v, _ := f.rat().Float64(); return v }
