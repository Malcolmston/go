package analyze

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestExplicitHookDependencies(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		want       bool
	}{
		{"state capture", "n,_:=react.UseState(0); react.UseEffectFn(func(){_ = n},[]any{})", true},
		{"state covered", "n,_:=react.UseState(0); react.UseEffectFn(func(){_ = n},[]any{n})", false},
		{"nil deps rerun", "n,_:=react.UseState(0); react.UseEffectFn(func(){_ = n},nil)", false},
		{"local shadow", "n:=1; _ = n; react.UseEffectFn(func(){n:=2; _ = n},[]any{})", false},
		{"props capture", "react.UseEffectFn(func(){_ = p.String(\"id\")},[]any{})", true},
		{"derived selector covered", "react.UseEffectFn(func(){_ = p.String(\"id\")},[]any{p.String(\"id\")})", false},
		{"stable setter ref and event", "_,set:=react.UseState(0); ref:=react.UseRef(0); event:=react.UseEffectEvent(func(){}); react.UseEffectFn(func(){set(1); _=ref.Current;event()},[]any{})", false},
		{"reducer dispatch", "_,dispatch:=react.UseReducer(func(a,b int)int{return a+b},0);react.UseEffectFn(func(){dispatch(1)},[]any{})", false},
		{"useMemo capture", "n:=1; _=react.UseMemo(func()int{return n+1},[]any{})", true},
		{"imperative handle", "n:=1; ref:=react.CreateRef[int]();react.UseImperativeHandle(ref,func()int{return n},[]any{})", true},
		{"package globals are not reactive", "react.UseEffectFn(func(){_ = global},[]any{})", false},
		{"dynamic deps intentionally unknown", "n:=1; deps:=[]any{};react.UseEffectFn(func(){_=n},deps)", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := "var global=1\nvar C react.Component=func(p react.Props)react.Node{" + tc.body + ";return nil}"
			if got := has(checks(t, body), "missing-dependency"); got != tc.want {
				t.Fatalf("got %v want %v", got, tc.want)
			}
		})
	}
}

func TestEffectEventDiagnostics(t *testing.T) {
	body := `var C react.Component=func(p react.Props)react.Node{
		event:=react.UseEffectEvent(func(){_ = p})
		event()
		react.UseEffectFn(func(){event()},[]any{event})
		return nil
	}`
	findings := checks(t, body)
	if !has(findings, "effect-event-render") || !has(findings, "effect-event-dependency") {
		t.Fatalf("%v", findings)
	}
	if has(findings, "missing-dependency") {
		t.Fatalf("Effect Event callback is not an effect deps capture: %v", findings)
	}
}
func TestLegacyImportAndKeyConstant(t *testing.T) {
	dir := t.TempDir()
	src := `package app
import r "github.com/malcolmston/react"
var C r.Component=func(p r.Props)r.Node{
	n,_:=r.UseState(0)
	r.UseEffectFn(func(){_=n},[]any{})
	for i:=range 2{ for range 2{r.H("li",r.Props{r.KeyProp:i})}}
	return nil
}`
	if err := os.WriteFile(filepath.Join(dir, "app.go"), []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	r, err := Run(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Findings) != 1 || !strings.Contains(r.Findings[0].Message, "n") {
		t.Fatalf("findings %+v", r.Findings)
	}
}
