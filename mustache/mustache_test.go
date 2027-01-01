package mustache

import "testing"

func TestRender(t *testing.T) {
	s, e := Render("{{#items}}{{name}}/{{root}};{{/items}}{{^none}}!{{/none}}", map[string]any{"items": []any{map[string]any{"name": "<a>"}}, "root": "ok"})
	if e != nil || s != "&lt;a&gt;/ok;!" {
		t.Fatal(s, e)
	}
}
func TestReject(t *testing.T) {
	for _, s := range []string{"{{#x}}", "{{/x}}", "{{> included}}", "{{constructor}}", "{{a()}}"} {
		if _, e := Render(s, nil); e == nil {
			t.Fatal("accepted", s)
		}
	}
}
