package tar

import (
	"bytes"
	"testing"
)

func TestArchive(t *testing.T) {
	entries := []Entry{{Name: "folder", Dir: true}, {Name: "folder/a.txt", Data: []byte("hello")}}
	b, e := Create(entries)
	if e != nil {
		t.Fatal(e)
	}
	v, e := Load(b)
	if e != nil || len(v) != 2 || !v[0].Dir || !bytes.Equal(v[1].Data, entries[1].Data) {
		t.Fatal(v, e)
	}
	for _, s := range []string{"../bad", "/bad", "a/../b", "C:/bad", "a\\b"} {
		if _, e := Create([]Entry{{Name: s}}); e == nil {
			t.Fatal("invalid name accepted", s)
		}
	}
	if _, e := Create([]Entry{{Name: "a"}, {Name: "a"}}); e == nil {
		t.Fatal("duplicate accepted")
	}
}
