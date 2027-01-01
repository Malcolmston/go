package fractionjs

import "testing"

func TestArithmetic(t *testing.T) {
	a, e := New("1/3")
	if e != nil {
		t.Fatal(e)
	}
	b, e := New("2/5")
	if e != nil {
		t.Fatal(e)
	}
	if a.Add(b).String() != "11/15" || a.String() != "1/3" {
		t.Fatal("arithmetic or mutation")
	}
	if _, e := a.Div(Fraction{}); e == nil {
		t.Fatal("divide by zero")
	}
	if v, e := a.Pow(-2); e != nil || v.String() != "9" {
		t.Fatal(v, e)
	}
	if _, e := New("1/0"); e == nil {
		t.Fatal("invalid")
	}
}
