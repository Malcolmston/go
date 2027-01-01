package camelcase

import "testing"

func TestConvert(t *testing.T) {
	for in, want := range map[string]string{"hello-world": "helloWorld", "XMLHttpRequest": "xmlHttpRequest", "foo2bar": "foo2Bar", "ñandú café": "ñandúCafé", " foo__bar. ": "fooBar"} {
		if got := Convert(in, Options{}); got != want {
			t.Fatalf("%s: %s != %s", in, got, want)
		}
	}
}
func TestOptions(t *testing.T) {
	if Convert("HTTP response", Options{PreserveConsecutiveUppercase: true}) != "HTTPResponse" {
		t.Fatal("acronym")
	}
	if Join([]string{"hello", "world"}, Options{PascalCase: true}) != "HelloWorld" {
		t.Fatal("join")
	}
}
