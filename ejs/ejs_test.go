package ejs

import "testing"

func TestRender(t *testing.T) {
	s, e := Render("<%= user.name %>|<%- user.name %>|<%# hi %>", map[string]any{"user": map[string]any{"name": "<X>"}})
	if e != nil || s != "&lt;X&gt;|<X>|" {
		t.Fatal(s, e)
	}
}
func TestReject(t *testing.T) {
	for _, s := range []string{"<% doSomething() %>", "<%= constructor %>", "<%= a+b %>", "<%= missing %>", "<%= user.name"} {
		if _, e := Render(s, nil); e == nil {
			t.Fatal("accepted", s)
		}
	}
}
