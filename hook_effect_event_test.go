package react

import (
	"encoding/json"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"testing"
)

func effectEventTrace() []string {
	var trace []string
	var installed func(string) string
	var comp Component = func(p Props) Node {
		room, theme := p.String("room"), p.String("theme")
		var event func(string) string
		UseLayoutEffectFn(func() { trace = append(trace, "layout:"+event("ready")) }, []any{theme})
		event = UseEffectEvent(func(message string) string {
			return room + ":" + theme + ":" + message
		})
		UseEffect(func() func() {
			trace = append(trace, "subscribe:"+room)
			installed = event
			return func() { trace = append(trace, "unsubscribe:"+room) }
		}, []any{room})
		return nil
	}
	el := func(room, theme string) *Element {
		return &Element{Type: comp, Props: Props{"room": room, "theme": theme}}
	}
	root := NewRoot(el("a", "light"))
	trace = append(trace, installed("one"))
	root.Render(el("a", "dark"))
	trace = append(trace, installed("two"))
	root.Render(el("b", "dark"))
	trace = append(trace, installed("three"))
	root.Unmount()
	return trace
}

func effectPhaseTrace() []string {
	var trace []string
	phases := func(who, id string) {
		effect := func(phase string) func() func() {
			return func() func() {
				trace = append(trace, who+":"+phase+":"+id)
				return func() { trace = append(trace, who+":"+phase+"-cleanup:"+id) }
			}
		}
		UseEffect(effect("passive"), []any{id})
		UseLayoutEffect(effect("layout"), []any{id})
		UseInsertionEffect(effect("insertion"), []any{id})
	}
	var child Component = func(p Props) Node { phases("child", p.String("id")); return nil }
	var parent Component = func(p Props) Node {
		phases("parent", p.String("id"))
		return &Element{Type: child, Props: p}
	}
	el := func(id string) *Element { return &Element{Type: parent, Props: Props{"id": id}} }
	root := NewRoot(el("1"))
	root.Render(el("2"))
	result := append([]string(nil), trace...)
	root.Unmount()
	return result
}

func TestUseEffectEventLatestCommittedCallback(t *testing.T) {
	want := []string{
		"layout:a:light:ready", "subscribe:a", "a:light:one",
		"layout:a:dark:ready", "a:dark:two",
		"unsubscribe:a", "subscribe:b", "b:dark:three", "unsubscribe:b",
	}
	if got := effectEventTrace(); !reflect.DeepEqual(got, want) {
		t.Fatalf("trace = %v; want %v", got, want)
	}
}

func TestUseEffectEventVariadicAndReturnValues(t *testing.T) {
	type namedCallback func(string, ...string) (string, int)
	var callback namedCallback
	var comp Component = func(p Props) Node {
		prefix := p.String("prefix")
		event := UseEffectEvent(namedCallback(func(first string, rest ...string) (string, int) {
			return prefix + first + strings.Join(rest, ""), len(rest)
		}))
		UseEffectFn(func() { callback = event }, []any{})
		return nil
	}
	el := func(prefix string) *Element { return &Element{Type: comp, Props: Props{"prefix": prefix}} }
	root := NewRoot(el("a"))
	root.Render(el("b"))
	if got, n := callback("x", "y", "z"); got != "bxyz" || n != 2 {
		t.Fatalf("callback = %q, %d", got, n)
	}
	root.Unmount()
}

func TestUseEffectEventRejectsRenderCall(t *testing.T) {
	var comp Component = func(Props) Node {
		event := UseEffectEvent(func() {})
		event()
		return nil
	}
	defer func() {
		if r := recover(); r == nil || !strings.Contains(r.(string), "during rendering") {
			t.Fatalf("panic = %v", r)
		}
	}()
	NewRoot(&Element{Type: comp, Props: Props{}})
}

func TestUseEffectEventAbortedRenderDoesNotPublish(t *testing.T) {
	var event func() string
	var comp Component = func(p Props) Node {
		value := p.String("value")
		cb := UseEffectEvent(func() string { return value })
		UseEffectFn(func() { event = cb }, []any{})
		if value == "bad" {
			panic("abort")
		}
		return nil
	}
	el := func(value string) *Element { return &Element{Type: comp, Props: Props{"value": value}} }
	root := NewRoot(el("old"))
	func() {
		defer func() {
			if r := recover(); r != "abort" {
				t.Fatalf("panic = %v", r)
			}
		}()
		root.Render(el("bad"))
	}()
	if got := event(); got != "old" {
		t.Fatalf("aborted render published %q", got)
	}
	root.Render(el("new"))
	if got := event(); got != "new" {
		t.Fatalf("successful render did not publish %q", got)
	}
	root.Unmount()
}

func TestHookDependenciesAreSnapshotNotAliased(t *testing.T) {
	deps := []any{"old"}
	var trace []string
	handle := &Ref[string]{}
	var comp Component = func(Props) Node {
		memo := UseMemo(func() string { return deps[0].(string) }, deps)
		UseEffectFn(func() { trace = append(trace, memo) }, deps)
		UseLayoutEffectFn(func() { trace = append(trace, "layout:"+memo) }, deps)
		UseInsertionEffect(func() func() { trace = append(trace, "insertion:"+memo); return nil }, deps)
		UseImperativeHandle(handle, func() string { return memo }, deps)
		return nil
	}
	el := &Element{Type: comp, Props: Props{}}
	root := NewRoot(el)
	deps[0] = "new"
	root.Render(el)
	want := []string{"insertion:old", "layout:old", "old", "insertion:new", "layout:new", "new"}
	if !reflect.DeepEqual(trace, want) || handle.Current != "new" {
		t.Fatalf("trace = %v, handle = %q", trace, handle.Current)
	}
	root.Unmount()
}

func TestImperativeHandleAvailableToParentLayout(t *testing.T) {
	handle := &Ref[string]{}
	var seen string
	var child Component = func(Props) Node { UseImperativeHandle(handle, func() string { return "child" }, []any{}); return nil }
	var parent Component = func(Props) Node {
		UseLayoutEffectFn(func() { seen = handle.Current }, []any{})
		return &Element{Type: child, Props: Props{}}
	}
	root := NewRoot(&Element{Type: parent, Props: Props{}})
	if seen != "child" {
		t.Fatalf("parent layout saw %q", seen)
	}
	root.Unmount()
}

func TestFailedRootDoesNotLeakQueuedEffects(t *testing.T) {
	var leaked bool
	var failure Component = func(Props) Node {
		UseLayoutEffectFn(func() { leaked = true }, nil)
		UseInsertionEffect(func() func() { leaked = true; return nil }, nil)
		panic("abort")
	}
	func() {
		defer func() {
			if r := recover(); r != "abort" {
				t.Fatalf("panic = %v", r)
			}
		}()
		NewRoot(&Element{Type: failure, Props: Props{}})
	}()
	var healthy Component = func(Props) Node { UseLayoutEffectFn(func() {}, nil); return nil }
	root := NewRoot(&Element{Type: healthy, Props: Props{}})
	if leaked {
		t.Fatal("abandoned root effects leaked into unrelated root")
	}
	root.Unmount()
}

func TestEffectDepsFromAbortedRenderDoNotSuppressRetry(t *testing.T) {
	var log []string
	var comp Component = func(p Props) Node {
		id := p.String("id")
		UseEffectFn(func() { log = append(log, id) }, []any{id})
		if abort, _ := p.Bool("abort"); abort {
			panic("abort")
		}
		return nil
	}
	el := func(id string, abort bool) *Element {
		return &Element{Type: comp, Props: Props{"id": id, "abort": abort}}
	}
	root := NewRoot(el("old", false))
	func() {
		defer func() {
			if r := recover(); r != "abort" {
				t.Fatalf("panic = %v", r)
			}
		}()
		root.Render(el("new", true))
	}()
	root.Render(el("new", false))
	if !reflect.DeepEqual(log, []string{"old", "new"}) {
		t.Fatalf("effects = %v", log)
	}
	root.Unmount()
}

func TestEffectUpdatePhasesMatchReact19(t *testing.T) {
	want := []string{
		"child:insertion:1", "parent:insertion:1", "child:layout:1", "parent:layout:1", "child:passive:1", "parent:passive:1",
		"child:insertion-cleanup:1", "child:insertion:2", "child:layout-cleanup:1",
		"parent:insertion-cleanup:1", "parent:insertion:2", "parent:layout-cleanup:1",
		"child:layout:2", "parent:layout:2",
		"child:passive-cleanup:1", "parent:passive-cleanup:1", "child:passive:2", "parent:passive:2",
	}
	if got := effectPhaseTrace(); !reflect.DeepEqual(got, want) {
		t.Fatalf("trace = %v; want %v", got, want)
	}
}

func TestReact19LiveHookOracle(t *testing.T) {
	modules := os.Getenv("REACT_ORACLE_NODE_MODULES")
	if modules == "" {
		t.Skip("set REACT_ORACLE_NODE_MODULES to a React 19 + matching ReactDOM + jsdom installation to execute live oracle")
	}
	cmd := exec.Command("node", "testdata/react19-hook-oracle.cjs")
	cmd.Env = append(os.Environ(), "NODE_PATH="+modules)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("React oracle: %v: %s", err, out)
	}
	var oracle struct {
		Version       string
		Trace, Phases []string
	}
	if err := json.Unmarshal(out, &oracle); err != nil {
		t.Fatalf("oracle result: %v: %s", err, out)
	}
	if !strings.HasPrefix(oracle.Version, "19.") {
		t.Fatalf("expected React 19, got %q", oracle.Version)
	}
	if got := effectEventTrace(); !reflect.DeepEqual(got, oracle.Trace) {
		t.Errorf("effect event: Go = %v, React = %v", got, oracle.Trace)
	}
	if got := effectPhaseTrace(); !reflect.DeepEqual(got, oracle.Phases) {
		t.Errorf("mount/update phases: Go = %v, React = %v", got, oracle.Phases)
	}
	t.Logf("live React %s verified %d effect-event and %d phase trace entries", oracle.Version, len(oracle.Trace), len(oracle.Phases))
}
