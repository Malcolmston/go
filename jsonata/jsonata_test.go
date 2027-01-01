package jsonata

import (
	"encoding/json"
	"fmt"
	"reflect"
	"sync"
	"testing"
)

func TestUndefinedAndNull(t *testing.T) {
	missing, err := Evaluate("missing", map[string]any{"nil": nil})
	if err != nil || missing.Defined {
		t.Fatalf("%#v %v", missing, err)
	}
	explicit, err := Evaluate("nil", map[string]any{"nil": nil})
	if err != nil || !explicit.Defined || explicit.Value != nil {
		t.Fatalf("%#v %v", explicit, err)
	}
}
func TestReusableExpression(t *testing.T) {
	e, err := Compile("items. {\"label\": name,\"root\": $$.group }")
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, err := e.Evaluate(map[string]any{"group": "G", "items": []map[string]any{{"name": "A"}, {"name": "B"}}})
			want := []any{map[string]any{"label": "A", "root": "G"}, map[string]any{"label": "B", "root": "G"}}
			if err != nil || !reflect.DeepEqual(r.Value, want) {
				t.Errorf("%#v %v", r, err)
			}
		}()
	}
	wg.Wait()
}
func TestQuotedReservedProperty(t *testing.T) {
	result, err := Evaluate("`true`", map[string]any{"true": "value"})
	if err != nil || result.Value != "value" {
		t.Fatalf("%#v %v", result, err)
	}
}
func TestCompileRejectsMalformed(t *testing.T) {
	for _, input := range []string{"a.", "[", "{foo:1}", "$abc", "\"unterminated", "a|b"} {
		if _, err := Compile(input); err == nil {
			t.Errorf("accepted %q", input)
		}
	}
}
func ExampleEvaluate() {
	result, _ := Evaluate("items.name", map[string]any{"items": []map[string]any{{"name": "a"}, {"name": "b"}}})
	b, _ := json.Marshal(result.Value)
	fmt.Println(string(b))
	// Output: ["a","b"]
}
