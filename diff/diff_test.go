package diff

import (
	"strings"
	"testing"
)

func TestReconstruct(t *testing.T) {
	for _, pair := range [][2]string{{"", ""}, {"abc", "axc"}, {"kitten", "sitting"}, {"a😀", "😀b"}, {"a\nb\n", "a\nc\n"}} {
		for _, fn := range []func(string, string) ([]Change, error){DiffChars, DiffLines} {
			cs, e := fn(pair[0], pair[1])
			if e != nil {
				t.Fatal(e)
			}
			var old, new strings.Builder
			for _, c := range cs {
				if !c.Added {
					old.WriteString(c.Value)
				}
				if !c.Removed {
					new.WriteString(c.Value)
				}
			}
			if old.String() != pair[0] || new.String() != pair[1] {
				t.Fatal(cs)
			}
		}
	}
}
func TestLimit(t *testing.T) {
	if _, e := DiffChars(strings.Repeat("a", 2000), strings.Repeat("b", 2000)); e == nil {
		t.Fatal("expected error")
	}
}
