package decamelize

import "testing"

func TestConvert(t *testing.T) {
	for in, want := range map[string]string{"fooBar": "foo_bar", "XMLHttpRequest": "xml_http_request", "foo2Bar": "foo2_bar", "fooABCDef": "foo_abc_def", "foo-Bar": "foo-bar"} {
		if got := Convert(in, Options{}); got != want {
			t.Fatalf("%q != %q", got, want)
		}
	}
}
func TestOptions(t *testing.T) {
	if WithSeparator("someURLThing", "-", Options{true}) != "some-URL-thing" {
		t.Fatal("preserve")
	}
	if WithSeparator("fooBar", "", Options{}) != "foobar" {
		t.Fatal("empty separator")
	}
}
