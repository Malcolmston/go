package ajv

import "testing"

func TestCompileAndValidate(t *testing.T) {
	s := Schema{"type": "object", "required": []string{"name"}, "properties": Schema{"name": Schema{"type": "string", "minLength": 2}}, "additionalProperties": false}
	v, e := Compile(s)
	if e != nil {
		t.Fatal(e)
	}
	s["additionalProperties"] = true
	if !v.Validate(map[string]any{"name": "Ada"}) || v.Validate(map[string]any{"name": "A"}) || v.Validate(map[string]any{"name": "Ada", "extra": 1}) || v.Validate(map[string]any{}) {
		t.Fatal("object validation")
	}
}
func TestRejectInvalidSchema(t *testing.T) {
	for _, s := range []any{nil, Schema{"$ref": "#"}, Schema{"minLength": -1}, Schema{"pattern": "["}} {
		if _, e := Compile(s); e == nil {
			t.Errorf("accepted %#v", s)
		}
	}
}
