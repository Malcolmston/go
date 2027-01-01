package react

import (
	"math"
	"testing"
)

func TestObjectsEqualFloatSemantics(t *testing.T) {
	type namedFloat float64
	minusZero := math.Copysign(0, -1)
	for _, tc := range []struct {
		name string
		a, b any
		want bool
	}{
		{"NaN", math.NaN(), math.NaN(), true},
		{"float32 NaN", float32(math.NaN()), float32(math.NaN()), true},
		{"named NaN", namedFloat(math.NaN()), namedFloat(math.NaN()), true},
		{"NaN and one", math.NaN(), 1.0, false},
		{"signed zero", 0.0, minusZero, false},
		{"float32 signed zero", float32(0), float32(minusZero), false},
		{"named signed zero", namedFloat(0), namedFloat(minusZero), false},
		{"zero", 0.0, 0.0, true},
		{"comparable struct with uncomparable dynamic values", struct{ V any }{[]int{1}}, struct{ V any }{[]int{1}}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ObjectsEqual(tc.a, tc.b); got != tc.want {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestNaNAndSignedZeroDependencies(t *testing.T) {
	runs := 0
	var C Component = func(p Props) Node {
		UseEffectFn(func() { runs++ }, []any{p.Get("x")})
		return nil
	}
	root := NewRoot(CreateElement(C, Props{"x": math.NaN()}))
	defer root.Unmount()
	root.Render(CreateElement(C, Props{"x": math.NaN()}))
	if runs != 1 {
		t.Fatalf("NaN reran effect: %d", runs)
	}
	root.Render(CreateElement(C, Props{"x": 0.0}))
	root.Render(CreateElement(C, Props{"x": math.Copysign(0, -1)}))
	if runs != 3 {
		t.Fatalf("signed zero did not rerun effect: %d", runs)
	}
}

func TestReact19RefPropAndImperativeHandleReplacement(t *testing.T) {
	refA, refB := &Ref[string]{}, &Ref[string]{}
	var C Component = func(p Props) Node {
		ref, _ := p.Get(RefProp).(*Ref[string])
		UseImperativeHandle(ref, func() string { return "handle" }, []any{})
		return H("span", nil, "child")
	}
	// A memo comparator that accepts all ordinary props must not ignore
	// a ref identity change.
	M := MemoWith(C, func(_, _ Props) bool { return true })
	for _, typ := range []any{C, M} {
		el := CreateElement(typ, Props{RefProp: refA})
		if el.Props.Get(RefProp) != refA || el.Ref != refA {
			t.Fatal("ref not preserved")
		}
		root := NewRoot(el)
		if refA.Current != "handle" {
			t.Fatal("ref not assigned")
		}
		clone := CloneElement(el, Props{RefProp: refB})
		root.Render(clone)
		if refA.Current != "" || refB.Current != "handle" {
			t.Fatalf("ref change did not transfer handle: %q, %q", refA.Current, refB.Current)
		}
		nilRef := CloneElement(clone, Props{RefProp: nil})
		if !nilRef.Props.Has(RefProp) || nilRef.Props.Get(RefProp) != nil {
			t.Fatal("explicit nil ref lost")
		}
		root.Render(nilRef)
		if refB.Current != "" {
			t.Fatal("ref cleared from props did not reset handle")
		}
		root.Render(CreateElement(typ, Props{RefProp: refA}))
		if refA.Current != "handle" {
			t.Fatal("ref reassignment after nil did not work")
		}
		root.Unmount()
		if refA.Current != "" {
			t.Fatal("unmount did not clear handle")
		}
	}
	host := H("div", Props{RefProp: refA})
	if host.Props.Has(RefProp) || host.Ref != refA {
		t.Fatal("host ref leaked into attributes")
	}
}

func TestDirectElementRefProp(t *testing.T) {
	ref := &Ref[string]{}
	var C Component = func(p Props) Node {
		if p.Get(RefProp) != ref {
			t.Fatal("direct Element ref wasn't forwarded")
		}
		return nil
	}
	el := &Element{Type: C, Props: Props{}, Ref: ref}
	root := NewRoot(el)
	root.Unmount()
	if el.Props.Has(RefProp) {
		t.Fatal("render mutated element props")
	}
}

func TestLazyComponentRefProp(t *testing.T) {
	ref := &Ref[string]{}
	var C Component = func(p Props) Node {
		got, _ := p.Get(RefProp).(*Ref[string])
		UseImperativeHandle(got, func() string { return "lazy" }, []any{})
		return nil
	}
	typ := Lazy(func() (Component, error) { return C, nil })
	typ.start()
	<-typ.ready
	root := NewRoot(CreateElement(typ, Props{RefProp: ref}))
	if ref.Current != "lazy" {
		t.Fatal("lazy component didn't receive the ref prop")
	}
	root.Unmount()
	if ref.Current != "" {
		t.Fatal("lazy handle was not cleaned up")
	}
}
