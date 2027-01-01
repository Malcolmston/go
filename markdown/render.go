package markdown

import (
	"strconv"
	"strings"
)

// hrefSafe reports whether a byte may appear literally in a rendered link
// destination. It mirrors the reference implementation's HREF_SAFE table.
func hrefSafe(c byte) bool {
	if isAlnum(c) {
		return true
	}
	return strings.IndexByte("-_.+!*(),%#@?=;:/$~", c) >= 0
}

// escapeHref percent-encodes a link destination the way CommonMark specifies.
func escapeHref(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	const hex = "0123456789ABCDEF"
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case hrefSafe(c):
			b.WriteByte(c)
		case c == '&':
			b.WriteString("&amp;")
		case c == '\'':
			b.WriteString("&#x27;")
		default:
			b.WriteByte('%')
			b.WriteByte(hex[c>>4])
			b.WriteByte(hex[c&0xF])
		}
	}
	return b.String()
}

// escapeHTML escapes the four characters that are unsafe in HTML text and
// attribute values.
func escapeHTML(s string) string {
	if !strings.ContainsAny(s, "&<>\"") {
		return s
	}
	var b strings.Builder
	b.Grow(len(s) + 8)
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '&':
			b.WriteString("&amp;")
		case '<':
			b.WriteString("&lt;")
		case '>':
			b.WriteString("&gt;")
		case '"':
			b.WriteString("&quot;")
		default:
			b.WriteByte(s[i])
		}
	}
	return b.String()
}

type htmlRenderer struct {
	b    strings.Builder
	opts Options
}

// cr writes a newline unless the output is empty or already ends with one.
func (r *htmlRenderer) cr() {
	s := r.b.String()
	if len(s) > 0 && s[len(s)-1] != '\n' {
		r.b.WriteByte('\n')
	}
}

func (r *htmlRenderer) render(n *Node) string {
	r.node(n, false)
	return r.b.String()
}

// inTightList reports whether a paragraph's <p> tags should be suppressed.
func inTightList(n *Node) bool {
	if n.parent == nil || n.parent.parent == nil {
		return false
	}
	gp := n.parent.parent
	return gp.Type == List && gp.Tight
}

func (r *htmlRenderer) children(n *Node, tight bool) {
	for _, c := range n.Children {
		r.node(c, tight)
	}
}

func (r *htmlRenderer) node(n *Node, tight bool) {
	switch n.Type {
	case Document:
		r.children(n, tight)

	case BlockQuote:
		r.cr()
		r.b.WriteString("<blockquote>\n")
		r.children(n, tight)
		r.cr()
		r.b.WriteString("</blockquote>\n")

	case List:
		r.cr()
		if n.Info == "ordered" {
			r.b.WriteString("<ol")
			if n.Level != 1 {
				r.b.WriteString(" start=\"")
				r.b.WriteString(strconv.Itoa(n.Level))
				r.b.WriteString("\"")
			}
			r.b.WriteString(">\n")
			r.children(n, n.Tight)
			r.cr()
			r.b.WriteString("</ol>\n")
		} else {
			r.b.WriteString("<ul>\n")
			r.children(n, n.Tight)
			r.cr()
			r.b.WriteString("</ul>\n")
		}

	case Item:
		r.cr()
		r.b.WriteString("<li>")
		r.children(n, tight)
		r.b.WriteString("</li>\n")

	case Heading:
		r.cr()
		lvl := strconv.Itoa(n.Level)
		r.b.WriteString("<h" + lvl + ">")
		r.children(n, tight)
		r.b.WriteString("</h" + lvl + ">\n")

	case CodeBlock:
		r.cr()
		r.b.WriteString("<pre><code")
		if info := firstWord(n.Info); info != "" {
			r.b.WriteString(" class=\"language-")
			r.b.WriteString(escapeHTML(info))
			r.b.WriteString("\"")
		}
		r.b.WriteString(">")
		r.b.WriteString(escapeHTML(n.Literal))
		r.b.WriteString("</code></pre>\n")

	case HTMLBlock:
		r.cr()
		if r.opts.HTML {
			r.b.WriteString(n.Literal)
		} else {
			r.b.WriteString(escapeHTML(n.Literal))
		}
		r.cr()

	case ThematicBreak:
		r.cr()
		r.b.WriteString("<hr />\n")

	case Paragraph:
		if inTightList(n) {
			r.children(n, tight)
			return
		}
		r.cr()
		r.b.WriteString("<p>")
		r.children(n, tight)
		r.b.WriteString("</p>\n")

	case Text:
		r.b.WriteString(escapeHTML(n.Literal))

	case SoftBreak:
		if r.opts.LineBreaks {
			r.b.WriteString("<br />\n")
		} else {
			r.b.WriteString("\n")
		}

	case HardBreak:
		r.b.WriteString("<br />\n")

	case Code:
		r.b.WriteString("<code>")
		r.b.WriteString(escapeHTML(n.Literal))
		r.b.WriteString("</code>")

	case HTMLInline:
		if r.opts.HTML {
			r.b.WriteString(n.Literal)
		} else {
			r.b.WriteString(escapeHTML(n.Literal))
		}

	case Emph:
		r.b.WriteString("<em>")
		r.children(n, tight)
		r.b.WriteString("</em>")

	case Strong:
		r.b.WriteString("<strong>")
		r.children(n, tight)
		r.b.WriteString("</strong>")

	case Link:
		r.b.WriteString("<a href=\"")
		r.b.WriteString(escapeHref(n.Destination))
		r.b.WriteString("\"")
		if n.Title != "" {
			r.b.WriteString(" title=\"")
			r.b.WriteString(escapeHTML(n.Title))
			r.b.WriteString("\"")
		}
		if r.opts.LinkTarget != "" {
			r.b.WriteString(" target=\"")
			r.b.WriteString(escapeHTML(r.opts.LinkTarget))
			r.b.WriteString("\"")
		}
		r.b.WriteString(">")
		r.children(n, tight)
		r.b.WriteString("</a>")

	case Image:
		r.b.WriteString("<img src=\"")
		r.b.WriteString(escapeHref(n.Destination))
		r.b.WriteString("\" alt=\"")
		r.b.WriteString(escapeHTML(plainText(n)))
		r.b.WriteString("\"")
		if n.Title != "" {
			r.b.WriteString(" title=\"")
			r.b.WriteString(escapeHTML(n.Title))
			r.b.WriteString("\"")
		}
		r.b.WriteString(" />")
	}
}

// firstWord returns the leading whitespace-delimited word of a fenced code
// block's info string.
func firstWord(s string) string {
	if i := strings.IndexAny(s, " \t\n"); i >= 0 {
		return s[:i]
	}
	return s
}

// plainText renders a node's inline descendants as unstyled text, which is
// what an image's alt attribute contains.
func plainText(n *Node) string {
	var b strings.Builder
	var walk func(*Node)
	walk = func(x *Node) {
		switch x.Type {
		case Text, Code, HTMLInline:
			b.WriteString(x.Literal)
		case SoftBreak, HardBreak:
			b.WriteString(" ")
		default:
			for _, c := range x.Children {
				walk(c)
			}
		}
	}
	for _, c := range n.Children {
		walk(c)
	}
	return b.String()
}
