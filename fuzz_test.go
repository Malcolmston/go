package markdown

import (
	"strings"
	"testing"
	"time"
)

func FuzzRender(f *testing.F) {
	for _, s := range []string{
		"# h\n", "> q\n\n- a\n  - b\n", "[a](b \"c\")\n", "![i](j)\n",
		"***a**b*\n", "`x``y`\n", "<div>\n\n</div>\n", "\ta\n", "[a]: /b\n\n[a]\n",
		"a\r\nb", "&#x1F600;", "*_*_*_", "[[[[[[]]]]]]", "<!-->", "~~~x~~~\n",
	} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, src string) {
		if len(src) > 1<<14 {
			t.Skip()
		}
		done := make(chan struct{})
		go func() {
			defer close(done)
			_ = Render(src)
			_ = New(Options{Typographer: true, LineBreaks: true}).Render(src)
		}()
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			t.Fatalf("Render did not terminate on %q", src)
		}
	})
}

func TestPathologicalInputs(t *testing.T) {
	cases := map[string]string{
		"nested brackets":    strings.Repeat("[", 500) + "a" + strings.Repeat("]", 500),
		"nested emphasis":    strings.Repeat("*", 2000),
		"unclosed links":     strings.Repeat("[a](", 1000),
		"backticks":          strings.Repeat("`", 1000) + "x",
		"deep quotes":        strings.Repeat("> ", 300) + "x\n",
		"deep lists":         strings.Repeat("  - a\n", 200),
		"many refs":          strings.Repeat("[a]: /b\n", 500),
		"long fence":         "```" + strings.Repeat("x", 5000) + "\n",
		"html-ish":           strings.Repeat("<a href='", 500),
		"tabs":               strings.Repeat("\t", 500) + "x\n",
		"entities":           strings.Repeat("&amp", 2000),
		"emphasis and links": strings.Repeat("*[a*](b)", 300),
	}
	for name, src := range cases {
		t.Run(name, func(t *testing.T) {
			done := make(chan struct{})
			go func() { defer close(done); _ = Render(src) }()
			select {
			case <-done:
			case <-time.After(20 * time.Second):
				t.Fatal("Render did not terminate")
			}
		})
	}
}
