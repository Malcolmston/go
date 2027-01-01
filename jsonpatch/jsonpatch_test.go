package jsonpatch

import (
	"encoding/json"
	"errors"
	"math"
	"reflect"
	"strings"
	"testing"
)

func patchError(t *testing.T, err error, name string, index int) {
	t.Helper()
	var got *PatchError
	if !errors.As(err, &got) || got.Name != name || got.Index != index {
		t.Fatalf("expected %s at %d, got %v", name, index, err)
	}
}

func TestApplyPatchAllOperations(t *testing.T) {
	document := map[string]any{
		"people": []any{map[string]any{"name": "Ada"}, map[string]any{"name": "Grace"}},
		"count":  2,
	}
	ops := []Operation{
		{Op: "test", Path: "/count", Value: 2.0},
		{Op: "replace", Path: "/people/0/name", Value: "Alice"},
		{Op: "add", Path: "/people/-", Value: map[string]any{"name": "Lin"}},
		{Op: "copy", From: "/people/1", Path: "/selected"},
		{Op: "move", From: "/people/2", Path: "/people/0"},
		{Op: "remove", Path: "/count"},
		{Op: "add", Path: "/selected/id", Value: nil},
	}
	result, err := ApplyPatch(document, ops)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"people":   []any{map[string]any{"name": "Lin"}, map[string]any{"name": "Alice"}, map[string]any{"name": "Grace"}},
		"selected": map[string]any{"name": "Grace", "id": nil},
	}
	if !equal(result.NewDocument, want) {
		t.Fatalf("result=%#v", result.NewDocument)
	}
	if len(result.Results) != 7 || result.Results[0].Test == nil || !*result.Results[0].Test ||
		result.Results[1].Removed != "Ada" || result.Results[2].Index == nil || *result.Results[2].Index != 2 ||
		!result.Results[5].HasRemoved || result.Results[5].Removed != 2 {
		t.Fatalf("unexpected operation results %#v", result.Results)
	}
	if !equal(document, map[string]any{"people": []any{map[string]any{"name": "Ada"}, map[string]any{"name": "Grace"}}, "count": 2}) {
		t.Fatalf("input changed: %#v", document)
	}
	// Copy and snapshots may not alias future changes.
	selected := result.NewDocument.(map[string]any)["selected"].(map[string]any)
	selected["name"] = "changed"
	people := result.NewDocument.(map[string]any)["people"].([]any)
	if people[2].(map[string]any)["name"] != "Grace" ||
		result.Results[3].NewDocument.(map[string]any)["selected"].(map[string]any)["name"] != "Grace" {
		t.Fatal("copied value or snapshot was aliased")
	}
}

func TestMutationAndOwnership(t *testing.T) {
	d := map[string]any{"a": []any{"zero", "one"}}
	value := map[string]any{"nested": []any{1}}
	r, err := ApplyPatch(d, []Operation{
		{Op: "remove", Path: "/a/0"},
		{Op: "add", Path: "/a/0", Value: "start"},
		{Op: "add", Path: "/object", Value: value},
		{Op: "replace", Path: "/object/nested/0", Value: 2},
	}, Options{MutateDocument: true})
	if err != nil {
		t.Fatal(err)
	}
	if !equal(d, r.NewDocument) || !equal(d["a"], []any{"start", "one"}) ||
		!equal(d["object"], map[string]any{"nested": []any{2}}) {
		t.Fatalf("wrong mutated document: %#v", d)
	}
	if !equal(value, map[string]any{"nested": []any{1}}) {
		t.Fatal("patch value was mutated")
	}
}

func TestRootAndPointers(t *testing.T) {
	for _, test := range []struct {
		name string
		op   Operation
		want any
	}{
		{"add", Operation{Op: "add", Path: "", Value: "new"}, "new"},
		{"replace", Operation{Op: "replace", Value: []any{1}}, []any{1}},
		{"remove", Operation{Op: "remove"}, nil},
		{"copy", Operation{Op: "copy", From: "/a"}, 1},
		{"move", Operation{Op: "move", From: "/a"}, 1},
		{"copy root", Operation{Op: "copy", Path: "/b", From: ""}, map[string]any{"a": 1, "b": map[string]any{"a": 1}}},
	} {
		t.Run(test.name, func(t *testing.T) {
			item, err := ApplyOperation(map[string]any{"a": 1}, test.op)
			if err != nil || !equal(item.NewDocument, test.want) {
				t.Fatalf("root op got %v, %v", item.NewDocument, err)
			}
		})
	}

	d := map[string]any{"": map[string]any{"a/b": map[string]any{"~1": "yes"}}}
	value, err := GetValueByPointer(d, "//a~1b/~01")
	if err != nil || value != "yes" {
		t.Fatalf("pointer returned %#v, %v", value, err)
	}
	if EscapePointerSegment("/~") != "~1~0" {
		t.Fatal("wrong escaping")
	}
	for _, p := range []string{"no-initial-slash", "/~", "/~2"} {
		_, err := GetValueByPointer(d, p)
		patchError(t, err, "OPERATION_PATH_INVALID", -1)
	}
	_, err = ApplyOperation(map[string]any{"a": 1}, Operation{Op: "move", Path: "/nested", From: ""})
	patchError(t, err, "OPERATION_PATH_INVALID", 0)
}

func TestValidation(t *testing.T) {
	for _, test := range []struct {
		doc  any
		ops  string
		name string
	}{
		{map[string]any{}, `[{"op":"bogus","path":""}]`, "OPERATION_OP_INVALID"},
		{map[string]any{}, `[{"op":"add","value":1}]`, "OPERATION_PATH_INVALID"},
		{map[string]any{}, `[{"op":"add","path":"/x"}]`, "OPERATION_VALUE_REQUIRED"},
		{map[string]any{}, `[{"op":"copy","path":"/x"}]`, "OPERATION_FROM_REQUIRED"},
		{map[string]any{}, `[{"op":"copy","path":"/x","from":"/missing"}]`, "OPERATION_FROM_UNRESOLVABLE"},
		{map[string]any{}, `[{"op":"add","path":"/missing/child","value":1}]`, "OPERATION_PATH_CANNOT_ADD"},
		{map[string]any{}, `[{"op":"test","path":"/x","value":null}]`, "TEST_OPERATION_FAILED"},
		{map[string]any{}, `[{"op":"remove","path":"/x"}]`, "OPERATION_PATH_UNRESOLVABLE"},
		{[]any{1}, `[{"op":"add","path":"/4","value":2}]`, "OPERATION_VALUE_OUT_OF_BOUNDS"},
		{[]any{1}, `[{"op":"add","path":"/bad","value":2}]`, "OPERATION_PATH_ILLEGAL_ARRAY_INDEX"},
	} {
		var ops []Operation
		if err := json.Unmarshal([]byte(test.ops), &ops); err != nil {
			t.Fatal(err)
		}
		patchError(t, Validate(ops, test.doc), test.name, 0)
	}
	doc := map[string]any{"a": 1}
	ops := []Operation{{Op: "replace", Path: "/a", Value: 2}, {Op: "test", Path: "/a", Value: 3}}
	if err := Validate(ops); err != nil {
		t.Fatal(err)
	}
	_, err := ApplyPatch(doc, ops)
	patchError(t, err, "TEST_OPERATION_FAILED", 1)
	if doc["a"] != 1 {
		t.Fatalf("failed immutable patch changed document: %#v", doc)
	}
}

func TestJSONValueSemantics(t *testing.T) {
	for _, pair := range [][2]any{
		{int(2), json.Number("2.00")},
		{float64(0), json.Number("-0e9999999999999999999")},
		{json.Number("2e100000000000000000000"), json.Number("20e99999999999999999999")},
		{json.Number("9007199254740993"), uint64(9007199254740993)},
		{map[string]any{"a": nil, "b": []any{1}}, map[string]any{"b": []any{1.0}, "a": nil}},
	} {
		if !equal(pair[0], pair[1]) {
			t.Errorf("not equal: %v %v", pair[0], pair[1])
		}
	}
	for _, pair := range [][2]any{{1, true}, {json.Number("9007199254740993"), float64(9007199254740993)}, {nil, []any{}}, {nil, map[string]any{}}, {map[string]any{"a": nil}, map[string]any{"b": nil}}} {
		if equal(pair[0], pair[1]) {
			t.Errorf("incorrectly equal: %v %v", pair[0], pair[1])
		}
	}
	for _, invalid := range []any{math.Inf(1), math.NaN(), json.Number("abc"), []string{"a"}, map[string]string{"v": "x"}} {
		if _, err := ApplyPatch(invalid, nil); err == nil {
			t.Errorf("accepted invalid Go JSON value %T", invalid)
		}
	}
	cyclic := map[string]any{}
	cyclic["self"] = cyclic
	if _, err := DeepClone(cyclic); err == nil {
		t.Fatal("accepted cycle")
	}
}

func TestCompareRoundTripAndInvertible(t *testing.T) {
	before := map[string]any{"a": []any{1, 2, 3}, "b/c": map[string]any{"~": "before"}, "d": nil}
	after := map[string]any{"a": []any{4, 2}, "b/c": map[string]any{"~": "after"}, "e": 5}
	ops, err := Compare(before, after, true)
	if err != nil {
		t.Fatal(err)
	}
	r, err := ApplyPatch(before, ops)
	if err != nil || !equal(r.NewDocument, after) {
		t.Fatalf("compare round trip returned %#v, %v", r.NewDocument, err)
	}
	for i, op := range ops {
		if op.Op == "replace" || op.Op == "remove" {
			if i == 0 || ops[i-1].Op != "test" || ops[i-1].Path != op.Path {
				t.Fatalf("missing guard: %#v", op)
			}
		}
	}
	second, err := Compare(before, after, true)
	if err != nil || !reflect.DeepEqual(ops, second) {
		t.Fatal("compare not deterministic")
	}
	d, err := Compare(nil, map[string]any{"a": 1})
	if err != nil || len(d) != 1 || d[0].Path != "" || d[0].Op != "replace" {
		t.Fatalf("root compare: %#v, %v", d, err)
	}
}

func TestOperationSerialization(t *testing.T) {
	input := `[{"op":"replace","path":"/x","value":null},{"op":"copy","path":"/y","from":""}]`
	var ops []Operation
	if err := json.Unmarshal([]byte(input), &ops); err != nil {
		t.Fatal(err)
	}
	if err := Validate(ops); err != nil {
		t.Fatal(err)
	}
	out, err := json.Marshal(ops)
	if err != nil || !strings.Contains(string(out), `"value":null`) || !strings.Contains(string(out), `"from":""`) {
		t.Fatalf("serialized operations: %s, %v", out, err)
	}
	out, err = json.Marshal(Operation{Op: "test", Path: "", Value: nil})
	if err != nil || !strings.Contains(string(out), `"value":null`) || !strings.Contains(string(out), `"path":""`) {
		t.Fatalf("programmatic operation: %s, %v", out, err)
	}
}

func FuzzCompareRoundTrip(f *testing.F) {
	f.Add(`{"a":[1,2],"x":null}`, `{"a":[2,3,4],"y":true}`)
	f.Add(`[0,null,{"a/b":1}]`, `{"new":"hello"}`)
	f.Add(`1e100000000000`, `2e100000000000`)
	f.Fuzz(func(t *testing.T, oldJSON, newJSON string) {
		if len(oldJSON)+len(newJSON) > 2048 || !json.Valid([]byte(oldJSON)) || !json.Valid([]byte(newJSON)) {
			return
		}
		read := func(raw string) any {
			var value any
			decoder := json.NewDecoder(strings.NewReader(raw))
			decoder.UseNumber()
			if err := decoder.Decode(&value); err != nil {
				t.Fatalf("valid JSON failed to decode: %v", err)
			}
			return value
		}
		before, after := read(oldJSON), read(newJSON)
		ops, err := Compare(before, after, true)
		if err != nil {
			var patchErr *PatchError
			if errors.As(err, &patchErr) && patchErr.Name == "OPERATION_PATH_INVALID" {
				// Guarded pointer keys are a deliberate policy restriction.
				return
			}
			t.Fatal(err)
		}
		result, err := ApplyPatch(before, ops)
		if err != nil || !equal(result.NewDocument, after) {
			t.Fatalf("round-trip failed: %#v, %v", result.NewDocument, err)
		}
	})
}
