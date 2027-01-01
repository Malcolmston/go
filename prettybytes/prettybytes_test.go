package prettybytes

import (
	"math"
	"testing"
)

func TestFormat(t *testing.T) {
	for _, c := range []struct {
		n    float64
		o    Options
		want string
	}{{1024, Options{}, "1.02 kB"}, {1024, Options{Binary: true}, "1 KiB"}, {-1000, Options{Signed: true}, "-1 kB"}, {0, Options{Signed: true}, " 0 B"}, {10, Options{Bits: true}, "10 b"}} {
		got, e := Format(c.n, c.o)
		if e != nil || got != c.want {
			t.Fatalf("%v %q %v", c, got, e)
		}
	}
	if _, e := Format(math.Inf(1), Options{}); e == nil {
		t.Fatal("expected error")
	}
}
