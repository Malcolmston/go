package markdown

import (
	"errors"
	"io"
	"strings"
	"testing"
)

func eq(t *testing.T, src, want string) {
	t.Helper()
	if got := Render(src); got != want {
		t.Errorf("Render(%q)\n got: %q\nwant: %q", src, got, want)
	}
}

func TestBlocksHeadings(t *testing.T) {
	eq(t, "# foo\n", "<h1>foo</h1>\n")
	eq(t, "###### foo\n", "<h6>foo</h6>\n")
	eq(t, "####### foo\n", "<p>####### foo</p>\n")
	eq(t, "#foo\n", "<p>#foo</p>\n")
	eq(t, "## foo ##\n", "<h2>foo</h2>\n")
	eq(t, "# foo#\n", "<h1>foo#</h1>\n")
	eq(t, "#\n", "<h1></h1>\n")
	eq(t, "Foo\n===\n", "<h1>Foo</h1>\n")
	eq(t, "Foo\n---\n", "<h2>Foo</h2>\n")
	eq(t, "Foo\nbar\n---\n", "<h2>Foo\nbar</h2>\n")
}

func TestBlocksThematicBreaks(t *testing.T) {
	eq(t, "***\n", "<hr />\n")
	eq(t, "---\n", "<hr />\n")
	eq(t, "_____________\n", "<hr />\n")
	eq(t, " - - -\n", "<hr />\n")
	eq(t, "_ _ _ _ a\n", "<p>_ _ _ _ a</p>\n")
}

func TestBlocksCode(t *testing.T) {
	eq(t, "    a simple\n      indented code block\n",
		"<pre><code>a simple\n  indented code block\n</code></pre>\n")
	eq(t, "```\n<\n >\n```\n", "<pre><code>&lt;\n &gt;\n</code></pre>\n")
	eq(t, "~~~\naaa\n~~~\n", "<pre><code>aaa\n</code></pre>\n")
	eq(t, "```ruby\ndef foo\n```\n",
		"<pre><code class=\"language-ruby\">def foo\n</code></pre>\n")
	eq(t, "```ruby startline=3\nx\n```\n",
		"<pre><code class=\"language-ruby\">x\n</code></pre>\n")
	// unterminated fence closes at end of document
	eq(t, "```\naaa\n", "<pre><code>aaa\n</code></pre>\n")
}

func TestBlocksQuotesAndLists(t *testing.T) {
	eq(t, "> # Foo\n> bar\n> baz\n",
		"<blockquote>\n<h1>Foo</h1>\n<p>bar\nbaz</p>\n</blockquote>\n")
	// lazy continuation
	eq(t, "> bar\nbaz\n", "<blockquote>\n<p>bar\nbaz</p>\n</blockquote>\n")
	eq(t, "- a\n- b\n", "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n")
	eq(t, "- a\n\n- b\n", "<ul>\n<li>\n<p>a</p>\n</li>\n<li>\n<p>b</p>\n</li>\n</ul>\n")
	eq(t, "3. a\n4. b\n", "<ol start=\"3\">\n<li>a</li>\n<li>b</li>\n</ol>\n")
	eq(t, "1. a\n2. b\n", "<ol>\n<li>a</li>\n<li>b</li>\n</ol>\n")
	// changing the bullet starts a new list
	eq(t, "- a\n+ b\n", "<ul>\n<li>a</li>\n</ul>\n<ul>\n<li>b</li>\n</ul>\n")
	// nested list with a blank line makes the outer list loose
	eq(t, "- one\n\n  two\n",
		"<ul>\n<li>\n<p>one</p>\n<p>two</p>\n</li>\n</ul>\n")
}

func TestBlocksHTMLAllSevenTypes(t *testing.T) {
	// 1: script/pre/style/textarea
	eq(t, "<pre>\nx\n</pre>\nok\n", "<pre>\nx\n</pre>\n<p>ok</p>\n")
	// 2: comment
	eq(t, "<!-- c -->\nok\n", "<!-- c -->\n<p>ok</p>\n")
	// 3: processing instruction
	eq(t, "<?php ?>\n\nok\n", "<?php ?>\n<p>ok</p>\n")
	// 4: declaration
	eq(t, "<!DOCTYPE html>\n\nok\n", "<!DOCTYPE html>\n<p>ok</p>\n")
	// 5: CDATA
	eq(t, "<![CDATA[x]]>\n\nok\n", "<![CDATA[x]]>\n<p>ok</p>\n")
	// 6: known block tag
	eq(t, "<div>\nx\n</div>\n", "<div>\nx\n</div>\n")
	// 7: any complete tag alone on a line
	eq(t, "<custom-tag>\nx\n</custom-tag>\n", "<custom-tag>\nx\n</custom-tag>\n")
}

func TestBlocksTabs(t *testing.T) {
	eq(t, "\tfoo\tbaz\t\tbim\n", "<pre><code>foo\tbaz\t\tbim\n</code></pre>\n")
	eq(t, "  \tfoo\tbaz\t\tbim\n", "<pre><code>foo\tbaz\t\tbim\n</code></pre>\n")
	eq(t, "  - foo\n\n\tbar\n",
		"<ul>\n<li>\n<p>foo</p>\n<p>bar</p>\n</li>\n</ul>\n")
	eq(t, "#\tFoo\n", "<h1>Foo</h1>\n")
}

func TestInlineEmphasis(t *testing.T) {
	eq(t, "*foo bar*\n", "<p><em>foo bar</em></p>\n")
	eq(t, "a * foo bar*\n", "<p>a * foo bar*</p>\n")
	eq(t, "**foo bar**\n", "<p><strong>foo bar</strong></p>\n")
	eq(t, "***foo***\n", "<p><em><strong>foo</strong></em></p>\n")
	eq(t, "foo_bar_\n", "<p>foo_bar_</p>\n") // intraword _ is not emphasis
	eq(t, "_foo bar_\n", "<p><em>foo bar</em></p>\n")
	eq(t, "foo_bar\n", "<p>foo_bar</p>\n")
	eq(t, "5*6*78\n", "<p>5<em>6</em>78</p>\n")
	// the rule-of-three case naive implementations miss
	eq(t, "*foo**bar**baz*\n", "<p><em>foo<strong>bar</strong>baz</em></p>\n")
	eq(t, "**foo*bar*baz**\n", "<p><strong>foo<em>bar</em>baz</strong></p>\n")
	eq(t, "*foo**bar*\n", "<p><em>foo**bar</em></p>\n")
	eq(t, "**foo*\n", "<p>*<em>foo</em></p>\n")
	// intraword underscore emphasis is forbidden
	eq(t, "foo-_(bar)_\n", "<p>foo-<em>(bar)</em></p>\n")
}

func TestInlineCodeSpans(t *testing.T) {
	eq(t, "`foo`\n", "<p><code>foo</code></p>\n")
	eq(t, "`` foo ` bar ``\n", "<p><code>foo ` bar</code></p>\n")
	eq(t, "` `` `\n", "<p><code>``</code></p>\n")
	eq(t, "`  `\n", "<p><code>  </code></p>\n")
	eq(t, "``\nfoo\n``\n", "<p><code>foo</code></p>\n")
	eq(t, "`foo\n", "<p>`foo</p>\n")
	eq(t, "`<a>`\n", "<p><code>&lt;a&gt;</code></p>\n")
}

func TestInlineLinksAndImages(t *testing.T) {
	eq(t, "[link](/uri \"title\")\n", "<p><a href=\"/uri\" title=\"title\">link</a></p>\n")
	eq(t, "[link](/uri)\n", "<p><a href=\"/uri\">link</a></p>\n")
	eq(t, "[link](</my uri>)\n", "<p><a href=\"/my%20uri\">link</a></p>\n")
	eq(t, "[link](foo%20b&auml;)\n", "<p><a href=\"foo%20b%C3%A4\">link</a></p>\n")
	// reference, collapsed and shortcut forms
	eq(t, "[foo][bar]\n\n[bar]: /url \"t\"\n", "<p><a href=\"/url\" title=\"t\">foo</a></p>\n")
	eq(t, "[foo][]\n\n[foo]: /url\n", "<p><a href=\"/url\">foo</a></p>\n")
	eq(t, "[foo]\n\n[foo]: /url\n", "<p><a href=\"/url\">foo</a></p>\n")
	// labels fold case and collapse internal whitespace
	eq(t, "[Foo\n  BAR]\n\n[foo bar]: /url\n", "<p><a href=\"/url\">Foo\nBAR</a></p>\n")
	// links may not contain links
	eq(t, "[a [b](c)](d)\n", "<p>[a <a href=\"c\">b</a>](d)</p>\n")
	eq(t, "![moon](/moon.jpg \"t\")\n", "<p><img src=\"/moon.jpg\" alt=\"moon\" title=\"t\" /></p>\n")
	eq(t, "![foo *bar*](/u)\n", "<p><img src=\"/u\" alt=\"foo bar\" /></p>\n")
	// images may contain links in their alt source
	eq(t, "![[a](b)](/u)\n", "<p><img src=\"/u\" alt=\"a\" /></p>\n")
}

func TestInlineAutolinksHTMLEscapesEntities(t *testing.T) {
	eq(t, "<http://foo.bar?q=a&b=c>\n",
		"<p><a href=\"http://foo.bar?q=a&amp;b=c\">http://foo.bar?q=a&amp;b=c</a></p>\n")
	eq(t, "<foo@bar.example.com>\n",
		"<p><a href=\"mailto:foo@bar.example.com\">foo@bar.example.com</a></p>\n")
	eq(t, "a <33> <__> b\n", "<p>a &lt;33&gt; &lt;__&gt; b</p>\n")
	eq(t, "<a href=\"x\">t</a>\n", "<p><a href=\"x\">t</a></p>\n")
	eq(t, "\\*not emph\\*\n", "<p>*not emph*</p>\n")
	eq(t, "\\<\\>\n", "<p>&lt;&gt;</p>\n")
	eq(t, "&amp; &copy; &#35; &#X22;\n", "<p>&amp; © # &quot;</p>\n")
	eq(t, "&nosuchentity;\n", "<p>&amp;nosuchentity;</p>\n")
	eq(t, "&#0;\n", "<p>�</p>\n")
}

func TestInlineBreaks(t *testing.T) {
	eq(t, "foo  \nbar\n", "<p>foo<br />\nbar</p>\n")
	eq(t, "foo\\\nbar\n", "<p>foo<br />\nbar</p>\n")
	eq(t, "foo \nbar\n", "<p>foo\nbar</p>\n")
	eq(t, "foo\nbar\n", "<p>foo\nbar</p>\n")
}

func TestLineEndingNormalization(t *testing.T) {
	eq(t, "a\r\nb\r\n", "<p>a\nb</p>\n")
	eq(t, "a\rb\r", "<p>a\nb</p>\n")
	eq(t, "a", "<p>a</p>\n")
	eq(t, "", "")
	eq(t, "foo\x00bar\n", "<p>foo�bar</p>\n")
}

func TestOptions(t *testing.T) {
	t.Run("HTMLDisabled", func(t *testing.T) {
		md := New(Options{})
		if got, want := md.Render("<div>\nx\n</div>\n"), "&lt;div&gt;\nx\n&lt;/div&gt;\n"; got != want {
			t.Errorf("got %q want %q", got, want)
		}
		if got, want := md.Render("a <b> c\n"), "<p>a &lt;b&gt; c</p>\n"; got != want {
			t.Errorf("got %q want %q", got, want)
		}
	})
	t.Run("LineBreaks", func(t *testing.T) {
		md := New(Options{HTML: true, LineBreaks: true})
		if got, want := md.Render("a\nb\n"), "<p>a<br />\nb</p>\n"; got != want {
			t.Errorf("got %q want %q", got, want)
		}
	})
	t.Run("LinkTarget", func(t *testing.T) {
		md := New(Options{HTML: true, LinkTarget: "_blank"})
		want := "<p><a href=\"/u\" target=\"_blank\">x</a></p>\n"
		if got := md.Render("[x](/u)\n"); got != want {
			t.Errorf("got %q want %q", got, want)
		}
	})
	t.Run("Typographer", func(t *testing.T) {
		md := New(Options{HTML: true, Typographer: true})
		for _, tc := range []struct{ in, want string }{
			{"\"quoted\"\n", "<p>“quoted”</p>\n"},
			{"a -- b --- c\n", "<p>a – b — c</p>\n"},
			{"wait...\n", "<p>wait…</p>\n"},
		} {
			if got := md.Render(tc.in); got != tc.want {
				t.Errorf("Render(%q) = %q, want %q", tc.in, got, tc.want)
			}
		}
	})
	t.Run("Defaults", func(t *testing.T) {
		if o := DefaultOptions(); !o.HTML || o.Typographer || o.LineBreaks || o.LinkTarget != "" {
			t.Errorf("unexpected defaults: %+v", o)
		}
	})
}

func TestRenderTo(t *testing.T) {
	var sb strings.Builder
	if err := RenderTo(&sb, "*x*\n"); err != nil {
		t.Fatal(err)
	}
	if sb.String() != "<p><em>x</em></p>\n" {
		t.Errorf("got %q", sb.String())
	}
	if err := New(DefaultOptions()).RenderTo(&sb, "y\n"); err != nil {
		t.Fatal(err)
	}
}

type failWriter struct{}

func (failWriter) Write([]byte) (int, error) { return 0, io.ErrShortWrite }

func TestRenderToError(t *testing.T) {
	err := RenderTo(failWriter{}, "x\n")
	if err == nil {
		t.Fatal("expected an error")
	}
	if !errors.Is(err, ErrWrite) {
		t.Errorf("errors.Is(err, ErrWrite) = false: %v", err)
	}
	if !errors.Is(err, ErrMarkdown) {
		t.Errorf("errors.Is(err, ErrMarkdown) = false: %v", err)
	}
	if !errors.Is(err, io.ErrShortWrite) {
		t.Errorf("underlying writer error not wrapped: %v", err)
	}
}

func TestParseAST(t *testing.T) {
	doc := Parse("# T\n\n- a\n- b\n\n```go\nx\n```\n\n[l](/u \"ti\")\n")
	if doc.Type != Document {
		t.Fatalf("root type = %v", doc.Type)
	}
	if len(doc.Children) != 4 {
		t.Fatalf("got %d children, want 4", len(doc.Children))
	}

	h := doc.Children[0]
	if h.Type != Heading || h.Level != 1 || h.Children[0].Literal != "T" {
		t.Errorf("heading = %+v", h)
	}

	l := doc.Children[1]
	if l.Type != List || l.Info != "bullet" || l.Literal != "-" || !l.Tight {
		t.Errorf("list = %+v", l)
	}
	if len(l.Children) != 2 || l.Children[0].Type != Item {
		t.Errorf("items = %+v", l.Children)
	}

	cb := doc.Children[2]
	if cb.Type != CodeBlock || cb.Info != "go" || cb.Literal != "x\n" {
		t.Errorf("code block = %+v", cb)
	}

	p := doc.Children[3]
	if p.Type != Paragraph || p.Children[0].Type != Link {
		t.Errorf("paragraph = %+v", p)
	}
	if link := p.Children[0]; link.Destination != "/u" || link.Title != "ti" {
		t.Errorf("link = %+v", link)
	}

	if got := l.Children[0].Parent(); got != l {
		t.Errorf("Parent() = %v", got)
	}
	if doc.FirstChild() != h || doc.LastChild() != p {
		t.Error("FirstChild/LastChild mismatch")
	}
	if (&Node{}).FirstChild() != nil || (&Node{}).LastChild() != nil {
		t.Error("empty node should have no children")
	}
}

func TestOrderedListStart(t *testing.T) {
	doc := Parse("7) a\n")
	l := doc.Children[0]
	if l.Type != List || l.Info != "ordered" || l.Level != 7 || l.Literal != ")" {
		t.Errorf("list = %+v", l)
	}
}

func TestWalk(t *testing.T) {
	doc := Parse("a *b* [c](/d)\n")
	var types []NodeType
	doc.Walk(func(n *Node) bool {
		types = append(types, n.Type)
		return n.Type != Link // do not descend into links
	})
	want := []NodeType{Document, Paragraph, Text, Emph, Text, Text, Link}
	if len(types) != len(want) {
		t.Fatalf("got %v, want %v", types, want)
	}
	for i := range want {
		if types[i] != want[i] {
			t.Fatalf("got %v, want %v", types, want)
		}
	}
	(*Node)(nil).Walk(func(*Node) bool { t.Fatal("nil walk called fn"); return true })
}

func TestAppendChild(t *testing.T) {
	p := &Node{Type: Paragraph}
	c := &Node{Type: Text, Literal: "x"}
	p.AppendChild(c)
	if len(p.Children) != 1 || c.Parent() != p {
		t.Error("AppendChild did not link the node")
	}
}

func TestNodeTypeString(t *testing.T) {
	for _, tc := range []struct {
		t    NodeType
		want string
	}{
		{Document, "document"}, {Paragraph, "paragraph"}, {Heading, "heading"},
		{BlockQuote, "block_quote"}, {List, "list"}, {Item, "item"},
		{CodeBlock, "code_block"}, {HTMLBlock, "html_block"},
		{ThematicBreak, "thematic_break"}, {Text, "text"}, {Emph, "emph"},
		{Strong, "strong"}, {Link, "link"}, {Image, "image"}, {Code, "code"},
		{HTMLInline, "html_inline"}, {SoftBreak, "softbreak"}, {HardBreak, "linebreak"},
		{NodeType(99), "NodeType(99)"},
	} {
		if got := tc.t.String(); got != tc.want {
			t.Errorf("NodeType(%d).String() = %q, want %q", tc.t, got, tc.want)
		}
	}
	if !Paragraph.IsBlock() || Emph.IsBlock() {
		t.Error("IsBlock classification is wrong")
	}
}

func TestLinkReferenceDefinitions(t *testing.T) {
	// definitions produce no output of their own
	eq(t, "[foo]: /url\n", "")
	// the first definition wins
	eq(t, "[f]: /a\n[f]: /b\n\n[f]\n", "<p><a href=\"/a\">f</a></p>\n")
	// title on the following line
	eq(t, "[f]:\n  /u\n  'ti'\n\n[f]\n", "<p><a href=\"/u\" title=\"ti\">f</a></p>\n")
	// a definition followed by content in the same paragraph
	eq(t, "[f]: /u\nbar\n", "<p>bar</p>\n")
	// unmatched reference stays literal
	eq(t, "[nope]\n", "<p>[nope]</p>\n")
	// full Unicode case folding of labels
	eq(t, "[ẞ]\n\n[SS]: /url\n", "<p><a href=\"/url\">ẞ</a></p>\n")
}

func TestEscapeHelpers(t *testing.T) {
	if got := escapeHTML(`a&b<c>d"e'f`); got != "a&amp;b&lt;c&gt;d&quot;e'f" {
		t.Errorf("escapeHTML = %q", got)
	}
	if got := escapeHTML("plain"); got != "plain" {
		t.Errorf("escapeHTML = %q", got)
	}
	if got := escapeHref("a b&c'd%20e"); got != "a%20b&amp;c&#x27;d%20e" {
		t.Errorf("escapeHref = %q", got)
	}
}

func TestNormalizeReference(t *testing.T) {
	for _, tc := range []struct{ in, want string }{
		{"  Foo   Bar  ", "FOO BAR"},
		{"Foo\n Bar", "FOO BAR"},
		{"ẞ", "SS"},
		{"", ""},
	} {
		if got := normalizeReference(tc.in); got != tc.want {
			t.Errorf("normalizeReference(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestUnescapeString(t *testing.T) {
	for _, tc := range []struct{ in, want string }{
		{"plain", "plain"},
		{`a\*b`, "a*b"},
		{`a\zb`, `a\zb`},
		{"&auml;", "ä"},
		{"&nope;", "&nope;"},
	} {
		if got := unescapeString(tc.in); got != tc.want {
			t.Errorf("unescapeString(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestConcurrentRender(t *testing.T) {
	md := New(DefaultOptions())
	const src = "# h\n\n- a\n- b\n\n*x* [y](/z)\n"
	want := md.Render(src)
	done := make(chan string, 8)
	for i := 0; i < 8; i++ {
		go func() { done <- md.Render(src) }()
	}
	for i := 0; i < 8; i++ {
		if got := <-done; got != want {
			t.Fatalf("concurrent render mismatch: %q", got)
		}
	}
}

func BenchmarkRender(b *testing.B) {
	src := strings.Repeat("# Heading\n\nSome *emphasised* text with a [link](/url).\n\n- a\n- b\n\n> quote\n\n```go\nfmt.Println()\n```\n\n", 20)
	b.ReportAllocs()
	b.SetBytes(int64(len(src)))
	for i := 0; i < b.N; i++ {
		_ = Render(src)
	}
}
