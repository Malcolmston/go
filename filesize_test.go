package filesize

import (
	"math"
	"testing"
)

func TestFormat(t *testing.T) {
	for _, c := range []struct {
		n    float64
		o    Options
		want string
	}{{1000, Options{}, "1 kB"}, {1024, Options{Base2: true, IEC: true}, "1 KiB"}, {-1000, Options{Bits: true}, "-8 kbit"}} {
		got, e := Format(c.n, c.o)
		if e != nil || got != c.want {
			t.Fatalf("%v %q %v", c, got, e)
		}
	}
	if _, e := Format(math.NaN(), Options{}); e == nil {
		t.Fatal("expected error")
	}
}
