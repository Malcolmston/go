package decimal

import (
	"errors"
	"testing"
)

func must(t *testing.T, s string) Decimal {
	t.Helper()
	d, err := New(s)
	if err != nil {
		t.Fatal(err)
	}
	return d
}
func TestArithmetic(t *testing.T) {
	a, b := must(t, "0.1"), must(t, "0.2")
	if a.Plus(b).String() != "0.3" || a.Times(b).String() != "0.02" || b.Minus(a).String() != "0.1" {
		t.Fatal("arithmetic")
	}
	q, err := must(t, "1").Div(must(t, "3"))
	if err != nil || q.String() != "0.33333333333333333333" {
		t.Fatalf("quotient: %v %v", q, err)
	}
	if a.String() != "0.1" || b.String() != "0.2" {
		t.Fatal("input mutation")
	}
	if _, err = a.Div(Decimal{}); !errors.Is(err, ErrDivisionByZero) {
		t.Fatal(err)
	}
}
func TestExactParsingAndComparison(t *testing.T) {
	for in, want := range map[string]string{".5": "0.5", "-0": "0", "123.4500": "123.45", "1e-6": "0.000001", "1e-7": "1e-7", "1e21": "1e+21", "2.5e25": "2.5e+25", "9007199254740993": "9007199254740993"} {
		if d := must(t, in); d.String() != want {
			t.Errorf("%q -> %q want %q", in, d, want)
		}
	}
	if !must(t, "2").Equal(must(t, "2.00")) || must(t, "9007199254740993").Cmp(must(t, "9007199254740992")) != 1 {
		t.Fatal("comparison")
	}
	var d Decimal
	if err := d.UnmarshalText([]byte("-12.3")); err != nil || !d.IsNegative() || d.Abs().String() != "12.3" || !d.Neg().Equal(must(t, "12.3")) {
		t.Fatal("sign/text operations")
	}
	out, err := d.MarshalText()
	if err != nil || string(out) != "-12.3" {
		t.Fatal("text marshaling")
	}
	if !((Decimal{}).IsZero()) || (Decimal{}).IsNegative() {
		t.Fatal("zero value")
	}
}
func TestContextRounding(t *testing.T) {
	for _, test := range []struct {
		mode               Rounding
		positive, negative string
	}{
		{RoundUp, "3", "-3"}, {RoundDown, "2", "-2"}, {RoundCeil, "3", "-2"}, {RoundFloor, "2", "-3"},
		{RoundHalfUp, "3", "-3"}, {RoundHalfDown, "2", "-2"}, {RoundHalfEven, "2", "-2"}, {RoundHalfCeil, "3", "-2"}, {RoundHalfFloor, "2", "-3"},
	} {
		p, err := must(t, "2.5").ToFixed(0, test.mode)
		if err != nil || p != test.positive {
			t.Errorf("mode %d positive %s %v", test.mode, p, err)
		}
		n, err := must(t, "-2.5").ToFixed(0, test.mode)
		if err != nil || n != test.negative {
			t.Errorf("mode %d negative %s %v", test.mode, n, err)
		}
	}
	ctx, err := NewContext(3, RoundHalfEven)
	if err != nil {
		t.Fatal(err)
	}
	a, _ := ctx.New("1.235")
	b, _ := ctx.New("0")
	if a.String() != "1.235" || a.Plus(b).String() != "1.24" {
		t.Fatal("context precision")
	}
	d, err := must(t, "9.999").ToSignificantDigits(3)
	if err != nil || d.String() != "10" {
		t.Fatal(d, err)
	}
	d, err = must(t, "-1.234").ToDecimalPlaces(2)
	if err != nil || d.String() != "-1.23" {
		t.Fatal(d, err)
	}
	fixed, err := must(t, "-0.0001").ToFixed(2)
	if err != nil || fixed != "-0.00" {
		t.Fatal(fixed, err)
	}
}
func TestErrors(t *testing.T) {
	for _, s := range []string{"", " NaN", "Infinity", "1/2", "abc", "1e99999", "1_2"} {
		if _, err := New(s); err == nil {
			t.Fatalf("accepted %s", s)
		}
	}
	if _, err := NewContext(0, RoundHalfUp); !errors.Is(err, ErrRange) {
		t.Fatal(err)
	}
	d := must(t, "2")
	for _, n := range []int{-1, 10001} {
		if _, err := d.ToFixed(n); !errors.Is(err, ErrRange) {
			t.Fatal(err)
		}
	}
	if _, err := d.ToSignificantDigits(0); !errors.Is(err, ErrRange) {
		t.Fatal(err)
	}
	if _, err := d.ToFixed(1, Rounding(99)); !errors.Is(err, ErrRange) {
		t.Fatal(err)
	}
}
