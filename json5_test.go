package json5

import (
	"reflect"
	"strings"
	"testing"
)

func TestParse(t *testing.T) {
	v, e := Parse("{/*note*/ answer:0x2a, name:'Ada', list:[1,2,],}")
	want := map[string]any{"answer": float64(42), "name": "Ada", "list": []any{float64(1), float64(2)}}
	if e != nil || !reflect.DeepEqual(v, want) {
		t.Fatal(v, e)
	}
}
func TestMalformed(t *testing.T) {
	for _, x := range []string{"[1,,2]", "{a:}", "/*", "Infinity", "01", "[1]x", strings.Repeat("[", 260) + strings.Repeat("]", 260)} {
		if _, e := Parse(x); e == nil {
			t.Fatal("accepted", x)
		}
	}
}
func TestUnmarshal(t *testing.T) {
	var v struct{ A int }
	if e := Unmarshal([]byte("{A:+4}"), &v); e != nil || v.A != 4 {
		t.Fatal(v, e)
	}
}
