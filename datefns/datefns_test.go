package datefns

import "testing"

func TestCalendar(t *testing.T) {
	a, e := Parse("2024-01-31T14:20:10.123Z")
	if e != nil {
		t.Fatal(e)
	}
	b, e := a.Add(1, "month")
	if e != nil || b.ISO() != "2024-02-29T14:20:10.123Z" {
		t.Fatal(b, e)
	}
	c, e := a.StartOf("month")
	if e != nil || c.ISO() != "2024-01-01T00:00:00.000Z" {
		t.Fatal(c, e)
	}
	d, e := a.EndOf("day")
	if e != nil || d.ISO() != "2024-01-31T23:59:59.999Z" {
		t.Fatal(d, e)
	}
	if !a.Before(b) || !a.After(c) || !a.Equal(a) {
		t.Fatal("comparison")
	}
}
func TestInput(t *testing.T) {
	if _, e := Parse("2023-02-29"); e == nil {
		t.Fatal("invalid accepted")
	}
	if _, e := FromUnixMillis(0).Add(5, "whatever"); e == nil {
		t.Fatal("invalid unit accepted")
	}
}
