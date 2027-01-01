package superstruct

import (
	"regexp"
	"testing"
)

func TestNestedSchema(t *testing.T) {
	s := Object(map[string]Schema{"name": String().Required().Min(2).Pattern(regexp.MustCompile("^[A-Z]")), "age": Number().Integer().Min(0).Optional(), "active": Boolean().Required(), "labels": Array(String().Min(1)).Optional()})
	if !IsValid(map[string]any{"name": "Ada", "active": true, "age": 10}, s) {
		t.Fatal("valid user")
	}
	for _, x := range []any{map[string]any{"name": "A", "active": true}, map[string]any{"name": "Ada", "active": "true"}, map[string]any{"name": "Ada", "active": true, "age": -1}, map[string]any{"name": "Ada", "active": true, "labels": []int{1}}, map[string]any{"active": true}} {
		if IsValid(x, s) {
			t.Errorf("accepted %#v", x)
		}
	}
}
func TestNullable(t *testing.T) {
	if !IsValid(nil, String().Nullable()) || IsValid(nil, String()) {
		t.Fatal("nullability")
	}
}
