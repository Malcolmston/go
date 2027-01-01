package zod

import (
	"errors"
	"math"
	"reflect"
	"testing"
)

func TestObjectOptionalNullAndDefaults(t *testing.T) {
	schema := Object(Shape{"name": String(), "alias": String().Optional(), "tags": Array(String()).Default([]string{"new"}), "note": String().Nullable()})
	got, err := schema.Parse(map[string]any{"name": "Ada", "note": nil, "extra": true})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]any{"name": "Ada", "tags": []any{"new"}, "note": nil}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v want %#v", got, want)
	}
	got.(map[string]any)["tags"].([]any)[0] = "changed"
	again := schema.SafeParse(map[string]any{"name": "Ada", "note": nil})
	if !again.Success || !reflect.DeepEqual(again.Data, want) {
		t.Fatalf("mutable default: %#v", again)
	}
	if schema.SafeParse(map[string]any{"name": "Ada", "alias": nil, "note": nil}).Success {
		t.Fatal("null is not optional")
	}
}
func TestIssuesIncludeNestedPaths(t *testing.T) {
	schema := Object(Shape{"users": Array(Object(Shape{"name": String()}))})
	_, err := schema.Parse(map[string]any{"users": []any{map[string]any{"name": 3}, map[string]any{}}})
	var validation *Error
	if !errors.As(err, &validation) || len(validation.Issues) != 2 {
		t.Fatalf("issues: %v", err)
	}
	for i, expected := range [][]any{{"users", 0, "name"}, {"users", 1, "name"}} {
		issue := validation.Issues[i]
		if issue.Code != "invalid_type" || !reflect.DeepEqual(issue.Path, expected) {
			t.Fatalf("issue %d: %#v", i, issue)
		}
	}
}
func TestImmutableBuilderAndInput(t *testing.T) {
	fields := Shape{"name": String()}
	schema := Object(fields)
	strict := schema.Strict()
	fields["changed"] = Boolean()
	original := map[string]any{"name": "Ada", "extra": 2}
	if !schema.SafeParse(original).Success || strict.SafeParse(original).Success {
		t.Fatal("object modifier mutated original")
	}
	if !reflect.DeepEqual(original, map[string]any{"name": "Ada", "extra": 2}) {
		t.Fatal("input mutated")
	}
	if !String().Min(3).SafeParse("abc").Success || String().Min(3).SafeParse("ab").Success {
		t.Fatal("length check")
	}
}
func TestArraysAndNumbers(t *testing.T) {
	if !Array(Number()).SafeParse([]int{1, 2}).Success {
		t.Fatal("typed slice")
	}
	for _, x := range []float64{math.Inf(1), math.NaN()} {
		if Number().SafeParse(x).Success {
			t.Fatal("non-finite input")
		}
	}
	if Number().Int().SafeParse(1.5).Success {
		t.Fatal("fraction passed integer schema")
	}
}
func TestTransformAndRefinement(t *testing.T) {
	schema := String().Trim().ToLowerCase().Refine(func(v any) bool { return v == "yes" }, "must be yes").Transform(func(v any) (any, error) { return true, nil })
	if r := schema.SafeParse("  YES "); !r.Success || r.Data != true {
		t.Fatalf("result: %#v", r)
	}
	if schema.SafeParse("no").Success {
		t.Fatal("refinement failed")
	}
}
