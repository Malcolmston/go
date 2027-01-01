package jsonc

import (
	"reflect"
	"testing"
)

func TestParse(t *testing.T) {
	v, e := Parse("{/* note */\"items\":[1,2,],\"url\":\"https://a.test\",}", Options{true})
	want := map[string]any{"items": []any{float64(1), float64(2)}, "url": "https://a.test"}
	if e != nil || !reflect.DeepEqual(v, want) {
		t.Fatal(v, e)
	}
}
func TestStrip(t *testing.T) {
	s, e := StripComments("a/* c */b//d\n", " ")
	if e != nil || s != "a       b   \n" {
		t.Fatal(s, e)
	}
}
func TestMalformed(t *testing.T) {
	for _, s := range []string{"/*", "[\"a\",]", "{", "[1,,2]"} {
		if _, e := Parse(s, Options{}); e == nil {
			t.Fatal(s)
		}
	}
}
