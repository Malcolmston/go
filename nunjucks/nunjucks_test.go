package nunjucks

import "testing"

func TestRender(t *testing.T) {
	s, e := Render("{% if on %}{% for x in items %}{{x}};{% endfor %}{% else %}none{% endif %}", map[string]any{"on": true, "items": []any{"A", "B"}})
	if e != nil || s != "A;B;" {
		t.Fatal(s, e)
	}
}
func TestReject(t *testing.T) {
	for _, s := range []string{"{% include 'file' %}", "{{ thing.foo() }}", "{{ constructor }}", "{% if x %}", "{{ x | unknown }}"} {
		if _, e := Render(s, nil); e == nil {
			t.Fatal("accepted", s)
		}
	}
}
