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

func TestEvaluationBudgetSharedAcrossProjection(t *testing.T) {
	budget := &evaluationBudget{work: 4, bytes: 100}
	data := defined([]any{"a", "b", "c"})
	_, err := projection(data, func(c context) (value, error) {
		if err := c.budget.take(1); err != nil {
			return value{}, err
		}
		return c.current, nil
	}, context{current: data, root: data, budget: budget})
	if e, ok := err.(*Error); !ok || e.Code != "D9001" {
		t.Fatalf("expected bounded evaluation error, got %v", err)
	}
}

func TestBudgetAccountsForLogicalResultSize(t *testing.T) {
	budget := &evaluationBudget{work: 100, bytes: 6}
	if err := budget.inspect([]any{"ok", "fine"}, 0); err != nil {
		t.Fatal(err)
	}
	if err := budget.inspect("more", 0); err == nil {
		t.Fatal("expected exhausted data budget")
	}
	e, err := Compile("items.name")
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		r, err := e.Evaluate(map[string]any{"items": []any{map[string]any{"name": "normal"}}})
		if err != nil || !r.Defined || r.Value != "normal" {
			t.Fatalf("independent evaluation failed: %#v %v", r, err)
		}
	}
}
