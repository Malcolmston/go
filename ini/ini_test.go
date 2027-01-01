package ini

import (
	"reflect"
	"testing"
)

func TestParseRoundtrip(t *testing.T) {
	m := map[string]any{"base": "root", "section": map[string]any{"flag": true, "item": []any{"a", "b"}, "z": " # lit"}}
	s := Stringify(m)
	o := Parse(s)
	if !reflect.DeepEqual(m, o) {
		t.Fatal(s, o)
	}
}
func TestParseSections(t *testing.T) {
	m := Parse("[a.b]\nx=1\ny[]=a\ny[]=b\n")
	b := m["a"].(map[string]any)["b"].(map[string]any)
	if b["x"] != "1" || len(b["y"].([]any)) != 2 {
		t.Fatal(b)
	}
}
func TestProtectedKeys(t *testing.T) {
	m := Parse("__proto__=x\n[constructor]\nflag=1\n")
	if len(m) != 0 {
		t.Fatal(m)
	}
}
