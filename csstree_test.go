package csstree

import "testing"

func TestParse(t *testing.T) {
	r, e := Parse("article { color: red !important; content: \"a;b:c\"; }")
	if e != nil || len(r) != 1 || len(r[0].Declarations) != 2 || !r[0].Declarations[0].Important {
		t.Fatal(r, e)
	}
	if v := Generate(r); v != "article{color:red!important;content:\"a;b:c\"}" {
		t.Fatal(v)
	}
	for _, s := range []string{"@media screen {}", "a{color:red", "a{ b{color:red} }", "a{width:calc(1px; }"} {
		if _, e := Parse(s); e == nil {
			t.Fatal("expected error", s)
		}
	}
}
