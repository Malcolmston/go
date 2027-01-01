package react

import (
	"encoding/json"
	"os"
	"os/exec"
	"reflect"
	"testing"
)

func describeChild(n Node) any {
	if el, ok := n.(*Element); ok && el != nil {
		tag, _ := HostTag(el)
		var key any
		if el.Key != "" {
			key = el.Key
		}
		return map[string]any{"tag": tag, "key": key}
	}
	return n
}
func describeChildren(nodes []Node) []any {
	out := make([]any, 0, len(nodes))
	for _, n := range nodes {
		out = append(out, describeChild(n))
	}
	return out
}
func TestChildrenModernEdgeCases(t *testing.T) {
	escaped := []Node{H("a", Props{KeyProp: "a:b=c/d"}), []Node{H("b", Props{KeyProp: "x"})}, H("c", nil)}
	if got, want := chDesc(ChildrenToArray(escaped)), "a#.$a=2b=0c/d b#.1:$x c#.2"; got != want {
		t.Fatalf("%q != %q", got, want)
	}
	result := ChildrenMap([]Node{H("a", Props{KeyProp: "a/b"})}, func(Node, int) Node { return []Node{H("b", Props{KeyProp: "q/r"}), nil, []Node{H("c", nil)}} })
	if got, want := chDesc(result), "b#.$a//b/.$q/r c#.$a//b/.2:0"; got != want {
		t.Fatalf("%q != %q", got, want)
	}
	if ChildrenCount(Frag(H("a", nil), H("b", nil))) != 1 {
		t.Fatal("fragment traversed")
	}
	var nilEl *Element
	if ChildrenCount(nilEl) != 0 || ChildrenCount([]Node{nilEl}) != 1 {
		t.Fatal("typed nil slots")
	}
	raw := []Node{"x", "y"}
	el := H("p", nil, raw...)
	raw[0] = "changed"
	if !reflect.DeepEqual(el.Props[ChildrenKey], []Node{"x", "y"}) {
		t.Fatal("caller mutated variadic backing slice")
	}
	child := H("i", nil)
	if H("a", nil, child).Props[ChildrenKey] != child || CloneElement(el, nil, child).Props[ChildrenKey] != child {
		t.Fatal("single child stored as a list")
	}
	if e := H("a", Props{ChildrenKey: child}, nil); !e.Props.Has(ChildrenKey) || e.Props.Get(ChildrenKey) != nil {
		t.Fatal("explicit nil did not override")
	}
}

func TestChildrenLiveReact(t *testing.T) {
	dir := os.Getenv("REACT_CHILDREN_ORACLE_DIR")
	if dir == "" {
		t.Skip("set REACT_CHILDREN_ORACLE_DIR to a directory with react@19.2.8 installed")
	}
	ch := chFixture()
	visited := []any{}
	ChildrenForEach(ch, func(n Node, i int) { visited = append(visited, []any{i, describeChild(n)}) })
	identity := func(c Node, _ int) Node { return c }
	wrap := func(c Node, _ int) Node { return H("li", nil) }
	keyed := func(c Node, _ int) Node { return H("li", Props{KeyProp: "w"}) }
	multi := func(c Node, _ int) Node { return []Node{H("i", Props{KeyProp: "p/q"}), H("b", nil)} }
	drop := func(Node, int) Node { return nil }
	bools := func(Node, int) Node { return false }
	pos := make([]Node, 12)
	for i := range pos {
		pos[i] = H("i", nil)
	}
	child := H("i", nil)
	_, onlyErr := ChildrenOnly([]Node{child})
	bare, bareErr := ChildrenOnly(child)
	got := map[string]any{
		"counts":            []int{ChildrenCount(nil), ChildrenCount(false), ChildrenCount(ch)},
		"array":             describeChildren(ChildrenToSlice(ch)),
		"visit":             visited,
		"wrap":              describeChildren(ChildrenMap(ch, wrap)),
		"keyed":             describeChildren(ChildrenMap(ch, keyed)),
		"multi":             describeChildren(ChildrenMap(ch, multi)),
		"drop":              describeChildren(ChildrenMap(ch, drop)),
		"bool":              describeChildren(ChildrenMap(ch, bools)),
		"identity":          describeChildren(ChildrenMap(ch, identity)),
		"escaped":           describeChildren(ChildrenToSlice([]Node{H("a", Props{KeyProp: "a:b=c/d"}), []Node{H("b", Props{KeyProp: "x"}), H("c", Props{KeyProp: "x"})}, H("d", Props{KeyProp: "x"})})),
		"pos36":             describeChildren(ChildrenToSlice(pos)),
		"mapperEscape":      describeChildren(ChildrenMap([]Node{H("a", Props{KeyProp: "a/b"})}, func(Node, int) Node { return H("b", Props{KeyProp: "q/r"}) })),
		"onlyArrayRejected": onlyErr != nil, "onlyBare": bareErr == nil && bare == child,
		"single":       H("div", nil, "one").Props.Get(ChildrenKey),
		"multiple":     H("div", nil, "one", "two").Props.Get(ChildrenKey),
		"cloneSingle":  CloneElement(H("div", nil, "old"), nil, "new").Props.Get(ChildrenKey),
		"explicitNull": H("div", Props{ChildrenKey: "old"}, nil).Props.Get(ChildrenKey),
	}
	const script = `
import React from 'react';
if (React.version !== '19.2.8') throw Error('unexpected React '+React.version);
const h=(type,key)=>React.createElement(type,key===undefined?null:{key});
const describe=n=>React.isValidElement(n)?{tag:n.type,key:n.key}:n;
const array=a=>a.map(describe);
const ch=[h('a','first'),null,h('b'),'text',false,[h('c'),true,h('d','last')]];
const visit=[];React.Children.forEach(ch,(n,i)=>visit.push([i,describe(n)]));
const child=h('i');let onlyArrayRejected=false;try{React.Children.only([child])}catch{onlyArrayRejected=true}
console.log(JSON.stringify({
 counts:[React.Children.count(null),React.Children.count(false),React.Children.count(ch)],
 array:array(React.Children.toArray(ch)),visit,
 wrap:array(React.Children.map(ch,()=>h('li'))),
 keyed:array(React.Children.map(ch,()=>h('li','w'))),
 multi:array(React.Children.map(ch,()=>[h('i','p/q'),h('b')])),
 drop:array(React.Children.map(ch,()=>null)),
 bool:array(React.Children.map(ch,()=>false)),
 identity:array(React.Children.map(ch,c=>c)),
 escaped:array(React.Children.toArray([h('a','a:b=c/d'),[h('b','x'),h('c','x')],h('d','x')])),
 pos36:array(React.Children.toArray(Array.from({length:12},()=>h('i')))),
 mapperEscape:array(React.Children.map([h('a','a/b')],()=>h('b','q/r'))),
 onlyArrayRejected,onlyBare:React.Children.only(child)===child,
 single:React.createElement('div',null,'one').props.children,
 multiple:React.createElement('div',null,'one','two').props.children,
 cloneSingle:React.cloneElement(React.createElement('div',null,'old'),null,'new').props.children,
 explicitNull:React.createElement('div',{children:'old'},null).props.children
}));`
	cmd := exec.Command("node", "--input-type=module", "-e", script)
	cmd.Dir = dir
	want, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("React oracle: %v: %s", err, want)
	}
	actual, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	var a, b map[string]any
	if err = json.Unmarshal(actual, &a); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(want, &b); err != nil {
		t.Fatal(err)
	}
	for key, v := range b {
		if !reflect.DeepEqual(a[key], v) {
			t.Errorf("%s: Go %v, React %v", key, a[key], v)
		}
	}
	if len(a) != len(b) {
		t.Fatalf("incomplete oracle: %d / %d", len(a), len(b))
	}
	t.Logf("%d upstream comparison groups", len(b))
}
