package turndown

import (
	"fmt"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

type Options struct {
	HeadingStyle     string
	BulletListMarker string
	CodeBlockStyle   string
	Fence            string
	EmDelimiter      string
	StrongDelimiter  string
	HR               string
}

func (o Options) normalized() (Options, error) {
	if o.HeadingStyle == "" {
		o.HeadingStyle = "setext"
	}
	if o.BulletListMarker == "" {
		o.BulletListMarker = "*"
	}
	if o.CodeBlockStyle == "" {
		o.CodeBlockStyle = "indented"
	}
	if o.Fence == "" {
		o.Fence = "```"
	}
	if o.EmDelimiter == "" {
		o.EmDelimiter = "_"
	}
	if o.StrongDelimiter == "" {
		o.StrongDelimiter = "**"
	}
	if o.HR == "" {
		o.HR = "* * *"
	}
	if o.HeadingStyle != "setext" && o.HeadingStyle != "atx" || o.CodeBlockStyle != "indented" && o.CodeBlockStyle != "fenced" || !strings.Contains("*+-", o.BulletListMarker) || len(o.BulletListMarker) != 1 || o.EmDelimiter != "*" && o.EmDelimiter != "_" || o.StrongDelimiter != "**" && o.StrongDelimiter != "__" || o.Fence != "~~~" && o.Fence != "```" {
		return o, fmt.Errorf("unsupported option")
	}
	return o, nil
}

var white = regexp.MustCompile(`[ \t\r\n\f]+`)
var ordered = regexp.MustCompile(`^([0-9]+)\.`)
var mdchars = strings.NewReplacer("\\", "\\\\", "*", "\\*", "_", "\\_", "[", "\\[", "]", "\\]", "`", "\\`")

func text(s string) string {
	orig := white.ReplaceAllString(s, " ")
	v := mdchars.Replace(orig)
	if strings.HasPrefix(v, "#") || strings.HasPrefix(v, "- ") || strings.HasPrefix(v, "+ ") || strings.HasPrefix(v, ">") {
		v = "\\" + v
	}
	if m := ordered.FindStringSubmatch(v); m != nil {
		v = m[1] + "\\" + v[len(m[1]):]
	}
	return v
}
func attr(n *html.Node, k string) string {
	for _, a := range n.Attr {
		if a.Key == k {
			return a.Val
		}
	}
	return ""
}
func trim(v string) string { return strings.Trim(v, " \t\r\n") }
func block(v string) string {
	v = trim(v)
	if v == "" {
		return ""
	}
	return "\n\n" + v + "\n\n"
}
func join(a, b string) string {
	if a == "" {
		return b
	}
	if b == "" {
		return a
	}
	if strings.HasSuffix(a, " ") && strings.HasPrefix(b, " ") {
		b = strings.TrimLeft(b, " ")
	}
	aN, bN := len(a)-len(strings.TrimRight(a, "\n")), len(b)-len(strings.TrimLeft(b, "\n"))
	if aN+bN > 2 && aN > 0 && bN > 0 {
		n := aN
		if bN > n {
			n = bN
		}
		a = strings.TrimRight(a, "\n") + strings.Repeat("\n", n)
		b = strings.TrimLeft(b, "\n")
	}
	if aN >= 2 {
		b = strings.TrimLeft(b, " \t")
	}
	if bN >= 2 {
		a = strings.TrimRight(a, " \t")
	}
	return a + b
}
func plain(n *html.Node) string {
	var b strings.Builder
	var walk func(*html.Node)
	walk = func(x *html.Node) {
		if x.Type == html.TextNode {
			b.WriteString(x.Data)
		}
		for c := x.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(n)
	return b.String()
}
func marker(s, delim string) string {
	t := trim(s)
	if t == "" {
		return s
	}
	left, right := "", ""
	if strings.HasPrefix(s, " ") {
		left = " "
	}
	if strings.HasSuffix(s, " ") {
		right = " "
	}
	return left + delim + t + delim + right
}
func backticks(s string) int {
	best, run := 0, 0
	for _, r := range s {
		if r == '`' {
			run++
			if run > best {
				best = run
			}
		} else {
			run = 0
		}
	}
	return best
}
func href(s string) string { return strings.NewReplacer("(", "\\(", ")", "\\)", " ", "%20").Replace(s) }
func title(s string) string {
	if s == "" {
		return ""
	}
	return " \"" + strings.ReplaceAll(white.ReplaceAllString(s, " "), "\"", "\\\"") + "\""
}

type renderer struct {
	o     Options
	nodes int
}

func (r *renderer) children(n *html.Node, depth int) (string, error) {
	var s string
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		x, e := r.render(c, depth+1)
		if e != nil {
			return "", e
		}
		s = join(s, x)
		if len(s) > 4_000_000 {
			return "", fmt.Errorf("output exceeds size limit")
		}
	}
	return s, nil
}
func (r *renderer) list(n *html.Node, depth int) (string, error) {
	var lines []string
	start := 1
	if x, e := strconv.Atoi(attr(n, "start")); e == nil {
		start = x
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type != html.ElementNode || c.Data != "li" {
			continue
		}
		s, e := r.children(c, depth+1)
		if e != nil {
			return "", e
		}
		s = trim(s)
		if s == "" {
			continue
		}
		prefix := r.o.BulletListMarker + "   "
		if n.Data == "ol" {
			prefix = strconv.Itoa(start) + ".  "
			start++
		}
		s = strings.ReplaceAll(s, "\n\n"+r.o.BulletListMarker+"   ", "\n"+r.o.BulletListMarker+"   ")
		s = strings.ReplaceAll(s, "\n", "\n"+strings.Repeat(" ", len(prefix)))
		lines = append(lines, prefix+s)
	}
	return block(strings.Join(lines, "\n")), nil
}
func (r *renderer) render(n *html.Node, depth int) (string, error) {
	r.nodes++
	if depth > 128 || r.nodes > 100_000 {
		return "", fmt.Errorf("HTML complexity exceeds limit")
	}
	if n.Type == html.TextNode {
		return text(n.Data), nil
	}
	if n.Type == html.CommentNode {
		return "", nil
	}
	if n.Type != html.ElementNode {
		return r.children(n, depth)
	}
	switch n.Data {
	case "ul", "ol":
		return r.list(n, depth)
	case "br":
		return "  \n", nil
	case "hr":
		return block(r.o.HR), nil
	case "pre":
		s := strings.TrimSuffix(plain(n), "\n")
		if r.o.CodeBlockStyle == "fenced" {
			lang := ""
			if x := n.FirstChild; x != nil && x.Type == html.ElementNode && x.Data == "code" {
				for _, class := range strings.Fields(attr(x, "class")) {
					if strings.HasPrefix(class, "language-") {
						lang = strings.TrimPrefix(class, "language-")
						break
					}
				}
			}
			f := r.o.Fence
			for strings.Contains(s, f) {
				f += string(f[0])
			}
			return "\n\n" + f + lang + "\n" + s + "\n" + f + "\n\n", nil
		}
		return "\n\n    " + strings.ReplaceAll(s, "\n", "\n    ") + "\n\n", nil
	case "code":
		s := trim(white.ReplaceAllString(plain(n), " "))
		if s == "" {
			return "", nil
		}
		delim := strings.Repeat("`", backticks(s)+1)
		if strings.HasPrefix(s, "`") || strings.HasSuffix(s, "`") {
			s = " " + s + " "
		}
		return delim + s + delim, nil
	case "img":
		src := attr(n, "src")
		if src == "" {
			return "", nil
		}
		return "![" + text(attr(n, "alt")) + "](" + href(src) + title(attr(n, "title")) + ")", nil
	}
	s, e := r.children(n, depth)
	if e != nil {
		return "", e
	}
	switch n.Data {
	case "p", "div", "section", "article", "main", "header", "footer", "aside", "nav", "figure", "figcaption", "address", "dl", "dt", "dd", "table", "tr":
		return block(s), nil
	case "em", "i":
		return marker(s, r.o.EmDelimiter), nil
	case "strong", "b":
		return marker(s, r.o.StrongDelimiter), nil
	case "a":
		u := attr(n, "href")
		if u == "" || trim(s) == "" {
			return s, nil
		}
		return "[" + trim(s) + "](" + href(u) + title(attr(n, "title")) + ")", nil
	case "blockquote":
		s = trim(s)
		if s == "" {
			return "", nil
		}
		return block("> " + strings.ReplaceAll(s, "\n", "\n> ")), nil
	case "h1", "h2", "h3", "h4", "h5", "h6":
		s = trim(s)
		if s == "" {
			return "", nil
		}
		level := int(n.Data[1] - '0')
		if r.o.HeadingStyle == "setext" && level <= 2 {
			sym := "="
			if level == 2 {
				sym = "-"
			}
			return block(s + "\n" + strings.Repeat(sym, utf8.RuneCountInString(s))), nil
		}
		return block(strings.Repeat("#", level) + " " + s), nil
	}
	return s, nil
}
func Convert(source string, options Options) (string, error) {
	if len(source) > 1_000_000 {
		return "", fmt.Errorf("HTML exceeds size limit")
	}
	o, e := options.normalized()
	if e != nil {
		return "", e
	}
	ctx := &html.Node{Type: html.ElementNode, Data: "div", DataAtom: atom.Div}
	ns, e := html.ParseFragment(strings.NewReader(source), ctx)
	if e != nil {
		return "", e
	}
	r := renderer{o: o}
	var out string
	for _, n := range ns {
		s, e := r.render(n, 0)
		if e != nil {
			return "", e
		}
		out = join(out, s)
		if len(out) > 4_000_000 {
			return "", fmt.Errorf("output exceeds size limit")
		}
	}
	out = strings.Trim(out, "\r\n")
	out = strings.TrimRight(out, " \t\r\n")
	if !strings.HasPrefix(out, "    ") {
		out = strings.TrimLeft(out, " \t")
	}
	return out, nil
}
func Turndown(source string) (string, error) { return Convert(source, Options{}) }
