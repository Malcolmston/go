package fflate

import (
	"bytes"
	"testing"
)

func TestWrappers(t *testing.T) {
	x := []byte("hello, compressed world")
	for _, p := range []struct {
		enc func([]byte, int) ([]byte, error)
		dec func([]byte) ([]byte, error)
	}{{Deflate, Inflate}, {Zlib, Unzlib}, {Gzip, Gunzip}} {
		for _, level := range []int{0, 1, 6, 9} {
			b, e := p.enc(x, level)
			if e != nil {
				t.Fatal(e)
			}
			v, e := p.dec(b)
			if e != nil || !bytes.Equal(v, x) {
				t.Fatal(v, e)
			}
		}
	}
	if _, e := Gzip(x, 10); e == nil {
		t.Fatal("expected level error")
	}
	if _, e := Gunzip([]byte("bad")); e == nil {
		t.Fatal("expected invalid gzip")
	}
}
