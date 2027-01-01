package humanizeduration

import (
	"math"
	"testing"
)

func TestHumanize(t *testing.T) {
	for _, c := range []struct {
		n    float64
		o    Options
		want string
	}{{0, Options{}, "0 seconds"}, {61000, Options{}, "1 minute, 1 second"}, {-1000, Options{}, "1 second"}, {1500, Options{Round: true}, "2 seconds"}, {3661000, Options{Largest: 2, Round: true}, "1 hour, 1 minute"}} {
		got, e := Humanize(c.n, c.o)
		if e != nil || got != c.want {
			t.Fatalf("%v %q %v", c, got, e)
		}
	}
	if _, e := Humanize(math.NaN(), Options{}); e == nil {
		t.Fatal("expected error")
	}
}
