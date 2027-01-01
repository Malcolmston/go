package querystring

import (
	"reflect"
	"testing"
)

func TestRepeated(t *testing.T) {
	v, e := Parse("?x=one&x=two&bare&empty=&space=a+b", Options{})
	want := map[string]any{"x": []any{"one", "two"}, "bare": nil, "empty": "", "space": "a b"}
	if e != nil || !reflect.DeepEqual(v, want) {
		t.Fatal(v, e)
	}
}
func TestEncode(t *testing.T) {
	s, e := Stringify(map[string]any{"z": "a b", "a": []string{"x", "y"}}, Options{Brackets: true})
	if e != nil || s != "a[]=x&a[]=y&z=a%20b" {
		t.Fatal(s, e)
	}
}
func TestInvalid(t *testing.T) {
	if _, e := Parse("x=%ZZ", Options{}); e == nil {
		t.Fatal("expected error")
	}
	if _, e := Stringify(map[string]any{"x": map[string]any{}}, Options{}); e == nil {
		t.Fatal("expected error")
	}
}
