package bignumber

import "testing"

func TestMath(t *testing.T) {
	a, e := New("0.1")
	if e != nil {
		t.Fatal(e)
	}
	b, _ := New("0.2")
	if a.Plus(b).String() != "0.3" || a.String() != "0.1" {
		t.Fatal("exact addition")
	}
	v, e := a.Div(b, 2, HalfUp)
	if e != nil || v.String() != "0.5" {
		t.Fatal(v, e)
	}
	x, _ := New("-1.245")
	if s, e := x.ToFixed(2, HalfEven); e != nil || s != "-1.24" {
		t.Fatal(s, e)
	}
	if _, e := a.Div(Decimal{}, 2, HalfUp); e == nil {
		t.Fatal("invalid division")
	}
	if v, _ := New("1e-8"); v.String() != "1e-8" {
		t.Fatal(v)
	}
}
