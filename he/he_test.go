package he

import "testing"

func TestEncode(t *testing.T) {
	s := "é < 😀"
	a := Encode(s, Options{})
	if a != "&#xE9; &#x3C; &#x1F600;" || Decode(a) != s {
		t.Fatal(a)
	}
	if Encode("©", Options{Decimal: true}) != "&#169;" {
		t.Fatal("decimal")
	}
}
func TestEscape(t *testing.T) {
	if Escape("<&\"'`>") != "&lt;&amp;&quot;&#x27;&#x60;&gt;" {
		t.Fatal("escape")
	}
	if Decode("&copy; &nbsp; &#x80;") != "© \u00a0 €" {
		t.Fatal("named decode")
	}
}
