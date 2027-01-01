package cronparser

import (
	"testing"
	"time"
)

func TestNextPrev(t *testing.T) {
	e, err := Parse("*/15 8-10 * * MON-FRI")
	if err != nil {
		t.Fatal(err)
	}
	d := time.Date(2024, 1, 5, 10, 45, 0, 0, time.UTC)
	n, err := e.Next(d)
	if err != nil || n.Format(time.RFC3339) != "2024-01-08T08:00:00Z" {
		t.Fatal(n, err)
	}
	p, err := e.Prev(n)
	if err != nil || !p.Equal(d) {
		t.Fatal(p, err)
	}
	if !e.Matches(p) {
		t.Fatal("match")
	}
}
func TestInvalid(t *testing.T) {
	for _, s := range []string{"60 * * * *", "* *", "* * * * 8", "*/0 * * * *", "2-1 * * * *"} {
		if _, e := Parse(s); e == nil {
			t.Error(s)
		}
	}
}
