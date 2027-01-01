package zod

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"reflect"
	"regexp"
	"sort"
	"testing"
)

type parityCase struct {
	ID     string `json:"id"`
	Schema string `json:"schema"`
	Input  any    `json:"input"`
}
type comparableIssue struct {
	Code string   `json:"code"`
	Path []any    `json:"path"`
	Keys []string `json:"keys,omitempty"`
}
type parityResult struct {
	ID      string            `json:"id"`
	Success bool              `json:"success"`
	Data    any               `json:"data,omitempty"`
	Issues  []comparableIssue `json:"issues,omitempty"`
}
type counts struct {
	Cases      int `json:"cases"`
	Match      int `json:"match"`
	Mismatch   int `json:"mismatch"`
	Deviations int `json:"deviations"`
}
type report struct {
	Library  string `json:"library"`
	Upstream string `json:"upstream"`
	GoModule string `json:"goModule"`
	counts
	Percent float64            `json:"parityPercent"`
	Groups  map[string]*counts `json:"groups"`
}

func registry() map[string]*Schema {
	return map[string]*Schema{
		"string": String(), "number": Number(), "bool": Boolean(), "stringLimits": String().Min(2).Max(5), "codepoints": String().Length(2), "multipleChecks": String().Min(3).Max(4).Regex(regexp.MustCompile("^[A-Z]+$")),
		"email": String().Email(), "regex": String().Regex(regexp.MustCompile("^[a-z]+$")),
		"normalized": String().Trim().ToLowerCase(), "uppercase": String().ToUpperCase(),
		"integer": Number().Int(), "positive": Number().Positive(), "bounded": Number().Min(0).Max(10),
		"enum": Enum("red", "blue"), "literal": Literal(3), "null": Null(), "stringArray": Array(String()).Min(1),
		"object": Object(Shape{"name": String(), "age": Number().Int().Optional()}),
		"strict": Object(Shape{"name": String()}).Strict(), "loose": Object(Shape{"name": String()}).Passthrough(),
		"optional": Object(Shape{"value": String().Optional()}), "nullable": Object(Shape{"value": String().Nullable()}),
		"nullish":         Object(Shape{"value": String().Nullish()}),
		"defaults":        Object(Shape{"role": String().Default("user"), "items": Array(String()).Default([]any{"starter"})}),
		"optionalDefault": Object(Shape{"role": String().Default("user").Optional()}),
		"nested":          Object(Shape{"users": Array(Object(Shape{"email": String().Email()}))}),
		"union":           Union(String(), Number()),
		"partial":         Object(Shape{"name": String(), "age": Number()}).Partial(),
		"extended":        Object(Shape{"name": String()}).Extend(Shape{"active": Boolean()}),
		"any":             Any(), "refine": Number().Refine(func(v any) bool { return v.(float64) == float64(int(v.(float64)/2)*2) }, "Expected even number"),
	}
}
func jsonNormalized(v any) any {
	raw, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	var out any
	if err := json.Unmarshal(raw, &out); err != nil {
		panic(err)
	}
	return out
}
func normalizeIssues(a []comparableIssue) []comparableIssue {
	for i := range a {
		a[i].Path = jsonNormalized(a[i].Path).([]any)
		sort.Strings(a[i].Keys)
	}
	sort.Slice(a, func(i, j int) bool {
		x, _ := json.Marshal(a[i])
		y, _ := json.Marshal(a[j])
		return string(x) < string(y)
	})
	return a
}
func TestUpstreamParity(t *testing.T) {
	if os.Getenv("RUN_UPSTREAM_PARITY") != "1" {
		t.Skip("set RUN_UPSTREAM_PARITY=1 after npm ci")
	}
	raw, err := os.ReadFile("parity/cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []parityCase
	if err = json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("node", "parity/upstream.mjs")
	out, err := cmd.Output()
	if err != nil {
		if e, ok := err.(*exec.ExitError); ok {
			t.Fatalf("upstream failed: %v: %s", err, e.Stderr)
		}
		t.Fatal(err)
	}
	var expected []parityResult
	if err = json.Unmarshal(out, &expected); err != nil {
		t.Fatal(err)
	}
	if len(expected) != len(cases) {
		t.Fatal("oracle case count differs")
	}
	schemas := registry()
	r := report{Library: "zod", Upstream: "zod@4.6.7", GoModule: "github.com/malcolmston/go/zod", Groups: map[string]*counts{}}
	for i, c := range cases {
		schema, ok := schemas[c.Schema]
		if !ok {
			t.Fatalf("unknown schema %s", c.Schema)
		}
		want := expected[i]
		if want.ID != c.ID {
			t.Fatalf("case ID mismatch: %v / %v", want.ID, c.ID)
		}
		parsed := schema.SafeParse(c.Input)
		got := parityResult{ID: c.ID, Success: parsed.Success, Data: jsonNormalized(parsed.Data)}
		if parsed.Error != nil {
			for _, issue := range parsed.Error.Issues {
				got.Issues = append(got.Issues, comparableIssue{Code: issue.Code, Path: issue.Path, Keys: issue.Keys})
			}
		}
		got.Issues = normalizeIssues(got.Issues)
		want.Issues = normalizeIssues(want.Issues)
		g := r.Groups[c.Schema]
		if g == nil {
			g = &counts{}
			r.Groups[c.Schema] = g
		}
		g.Cases++
		r.Cases++
		if reflect.DeepEqual(got, want) {
			g.Match++
			r.Match++
		} else {
			g.Mismatch++
			r.Mismatch++
			t.Errorf("%s: got %+v; want %+v", c.ID, got, want)
		}
	}
	r.Percent = float64(r.Match) / float64(r.Cases) * 100
	jsonReport, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("parity.json", append(jsonReport, '\n'), 0644); err != nil {
		t.Fatal(err)
	}
	fmt.Printf("Measured upstream parity: %d/%d (%.2f%%)\n", r.Match, r.Cases, r.Percent)
}
