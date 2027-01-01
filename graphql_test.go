package graphql

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"
)

func TestSchemaValidation(t *testing.T) {
	for _, sdl := range []string{"type Query { x: Missing }", "type Query { x: Int x: Float }", "type Person { name: String }", "type Query {}", "type Query { x: [Int }"} {
		if _, err := BuildSchema(sdl); err == nil {
			t.Errorf("accepted malformed schema %q", sdl)
		}
	}
}
func TestParseAST(t *testing.T) {
	doc, err := Parse("query Name { alias: me { name } }")
	if err != nil {
		t.Fatal(err)
	}
	if doc.Name != "Name" || len(doc.Selections) != 1 || doc.Selections[0].Alias != "alias" || doc.Selections[0].Name != "me" || doc.Selections[0].Selections[0].Name != "name" {
		t.Fatalf("unexpected AST %#v", doc)
	}
}
func TestExecutionNoMutation(t *testing.T) {
	schema, _ := BuildSchema("type Query { users: [User!]! } type User { name: String! age: Int }")
	root := map[string]any{"users": []map[string]any{{"name": "A", "age": 12}}}
	result := Execute(schema, "{users{name}}", root)
	if !result.HasData || len(result.Errors) != 0 {
		t.Fatalf("%#v", result)
	}
	b, _ := json.Marshal(result)
	if string(b) != "{\"data\":{\"users\":[{\"name\":\"A\"}]}}" {
		t.Fatal(string(b))
	}
	if root["users"].([]map[string]any)[0]["age"] != 12 {
		t.Fatal("root data mutated")
	}
}
func TestNonNullFailurePath(t *testing.T) {
	schema, _ := BuildSchema("type Query { users: [User!]! } type User { name: String! }")
	result := Execute(schema, "{people: users { name }}", map[string]any{"users": []any{map[string]any{"name": nil}}})
	if !result.HasData || result.Data != nil || len(result.Errors) != 1 || !reflect.DeepEqual(result.Errors[0].Path, []any{"people", 0, "name"}) {
		t.Fatalf("unexpected response %#v", result)
	}
}
func TestNestingGuard(t *testing.T) {
	if _, err := Parse(strings.Repeat("{x", 140) + strings.Repeat("}", 140)); err == nil {
		t.Fatal("expected nesting guard")
	}
}
func ExampleExecute() {
	schema, _ := BuildSchema("type Query { hello: String }")
	result := Execute(schema, "{greeting: hello}", map[string]any{"hello": "world"})
	b, _ := json.Marshal(result)
	fmt.Println(string(b))
	// Output: {"data":{"greeting":"world"}}
}

func TestMergeFieldsOwnsSelectionsAndPreservesOrder(t *testing.T) {
	first := make([]Field, 1, 4)
	first[0] = Field{Name: "name"}
	backing := first[:cap(first)]
	backing[1] = Field{Name: "unchanged"}
	fields := []Field{
		{Name: "person", Selections: first},
		{Name: "other"},
		{Name: "person", Selections: []Field{{Name: "age"}}},
		{Name: "person", Selections: []Field{{Name: "id"}}},
	}
	got := mergeFields(fields)
	if len(got) != 2 || got[0].Name != "person" || got[1].Name != "other" ||
		!reflect.DeepEqual(got[0].Selections, []Field{{Name: "name"}, {Name: "age"}, {Name: "id"}}) {
		t.Fatalf("unexpected merged selections: %#v", got)
	}
	if len(fields[0].Selections) != 1 || backing[1].Name != "unchanged" {
		t.Fatal("merging mutated source selection storage")
	}
}
