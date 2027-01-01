package chroma

import "testing"

func TestColor(t *testing.T) {
	a, e := New("#F00")
	if e != nil || a.R != 255 || a.G != 0 {
		t.Fatal(a, e)
	}
	b, _ := New("white")
	c, _ := New("black")
	if Contrast(b, c) != 21 {
		t.Fatal(Contrast(b, c))
	}
	if _, e := New("invalid"); e == nil {
		t.Fatal("expected error")
	}
	h := a.HSL()
	if h[0] != 0 {
		t.Fatal(h)
	}
}
