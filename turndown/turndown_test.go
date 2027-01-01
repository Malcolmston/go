package turndown

import "testing"

func TestMarkdown(t *testing.T) {
	s, e := Turndown("<h1>Hi</h1><p><strong>Go</strong> and <a href=\"/a\">link</a></p>")
	if e != nil || s != "Hi\n==\n\n**Go** and [link](/a)" {
		t.Fatal(s, e)
	}
}
func TestFenced(t *testing.T) {
	s, e := Convert("<pre><code class=\"language-go\">fmt.Println()</code></pre>", Options{CodeBlockStyle: "fenced", Fence: "~~~"})
	if e != nil || s != "~~~go\nfmt.Println()\n~~~" {
		t.Fatal(s, e)
	}
}
func TestOptions(t *testing.T) {
	if _, e := Convert("x", Options{HeadingStyle: "unknown"}); e == nil {
		t.Fatal("invalid option accepted")
	}
}
