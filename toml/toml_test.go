package toml

import (
	"reflect"
	"strings"
	"testing"
)

func TestParse(t *testing.T) {
	got, e := Parse("title = \"Polaris\"\n[owner]\nname='Ada'\n[server]\nports=[80,443]\nflags={tls=true, retry=3}\n")
	if e != nil {
		t.Fatal(e)
	}
	want := map[string]any{"title": "Polaris", "owner": map[string]any{"name": "Ada"}, "server": map[string]any{"ports": []any{int64(80), int64(443)}, "flags": map[string]any{"tls": true, "retry": int64(3)}}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v", got)
	}
}
func TestReject(t *testing.T) {
	for _, s := range []string{"x=1\nx=2", "x=01", "x=[1,,2]", "x=\"bad\\q\"", "x=1\n[x]", "a={b=1}\na.c=3", "x=" + strings.Repeat("[", 70), "x=" + strings.Repeat("a", MaxDocumentBytes)} {
		if _, e := Parse(s); e == nil {
			t.Errorf("accepted %q", s[:min(len(s), 100)])
		}
	}
}
func FuzzParse(f *testing.F) {
	f.Add("x = 1")
	f.Add("a = { x=2 }")
	f.Fuzz(func(t *testing.T, s string) { _, _ = Parse(s) })
}
