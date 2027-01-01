package nunjucks

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const liquid = false

type token struct {
	kind  byte
	value string
}
type node struct {
	kind      byte
	text, arg string
	sub, alt  []node
}

var pathRE = regexp.MustCompile(`^[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_0-9]+)*$`)
var loopRE = regexp.MustCompile(`^([A-Za-z_][A-Za-z_0-9]*)\s+in\s+(.+)$`)
var escapes = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&#39;")

func Escape(s string) string { return escapes.Replace(s) }
func tokens(s string) ([]token, error) {
	var out []token
	for len(s) > 0 {
		best := -1
		kind := byte(0)
		open, close := "", ""
		for _, pair := range [][3]string{{"{{", "}}", "v"}, {"{%", "%}", "b"}, {"{#", "#}", "c"}} {
			if liquid && pair[2] == "c" {
				continue
			}
			i := strings.Index(s, pair[0])
			if i >= 0 && (best < 0 || i < best) {
				best = i
				open = pair[0]
				close = pair[1]
				kind = pair[2][0]
			}
		}
		if best < 0 {
			out = append(out, token{'t', s})
			break
		}
		if best > 0 {
			out = append(out, token{'t', s[:best]})
		}
		s = s[best+len(open):]
		end := strings.Index(s, close)
		if end < 0 {
			return nil, fmt.Errorf("unclosed tag")
		}
		v := strings.TrimSpace(s[:end])
		s = s[end+len(close):]
		if v == "" && kind != 'c' {
			return nil, fmt.Errorf("empty tag")
		}
		if kind == 'c' {
			continue
		}
		if liquid && kind == 'b' && v == "comment" {
			j := strings.Index(s, "{% endcomment %}")
			if j < 0 {
				return nil, fmt.Errorf("unclosed comment")
			}
			s = s[j+len("{% endcomment %}"):]
			continue
		}
		out = append(out, token{kind, v})
	}
	return out, nil
}
func parse(ts []token, i *int, ends string, depth int) ([]node, string, error) {
	if depth > 64 {
		return nil, "", fmt.Errorf("block nesting exceeds 64")
	}
	var out []node
	for *i < len(ts) {
		t := ts[*i]
		*i++
		if t.kind != 'b' {
			out = append(out, node{kind: t.kind, text: t.value})
			continue
		}
		words := strings.Fields(t.value)
		tag := words[0]
		arg := strings.TrimSpace(strings.TrimPrefix(t.value, tag))
		if strings.Contains(" "+ends+" ", " "+tag+" ") {
			if arg != "" {
				return nil, "", fmt.Errorf("unexpected arguments")
			}
			return out, tag, nil
		}
		switch tag {
		case "if", "unless":
			if tag == "unless" && !liquid {
				return nil, "", fmt.Errorf("unsupported tag")
			}
			if arg == "" {
				return nil, "", fmt.Errorf("missing condition")
			}
			end := "end" + tag
			sub, stop, e := parse(ts, i, "else "+end, depth+1)
			if e != nil {
				return nil, "", e
			}
			var alt []node
			if stop == "else" {
				alt, _, e = parse(ts, i, end, depth+1)
				if e != nil {
					return nil, "", e
				}
			}
			k := byte('i')
			if tag == "unless" {
				k = 'u'
			}
			out = append(out, node{kind: k, text: arg, sub: sub, alt: alt})
		case "for":
			m := loopRE.FindStringSubmatch(arg)
			if m == nil {
				return nil, "", fmt.Errorf("expected for name in path")
			}
			sub, stop, e := parse(ts, i, "else endfor", depth+1)
			if e != nil {
				return nil, "", e
			}
			var alt []node
			if stop == "else" {
				alt, _, e = parse(ts, i, "endfor", depth+1)
				if e != nil {
					return nil, "", e
				}
			}
			out = append(out, node{kind: 'f', text: m[2], arg: m[1], sub: sub, alt: alt})
		default:
			return nil, "", fmt.Errorf("unsupported block %s", tag)
		}
	}
	if ends != "" {
		return nil, "", fmt.Errorf("unclosed block")
	}
	return out, "", nil
}

type missing struct{}
type value struct {
	data any
	safe bool
}

func path(ctx []map[string]any, p string) (any, error) {
	if !pathRE.MatchString(p) {
		return nil, fmt.Errorf("unsupported expression %q", p)
	}
	parts := strings.Split(p, ".")
	for _, n := range parts {
		if n == "constructor" || n == "prototype" || n == "__proto__" {
			return nil, fmt.Errorf("invalid field")
		}
	}
	var v any
	ok := false
	for i := len(ctx) - 1; i >= 0; i-- {
		v, ok = ctx[i][parts[0]]
		if ok {
			break
		}
	}
	if !ok {
		return missing{}, nil
	}
	for _, p := range parts[1:] {
		switch x := v.(type) {
		case map[string]any:
			v, ok = x[p]
			if !ok {
				return missing{}, nil
			}
		case []any:
			if p == "length" || liquid && p == "size" {
				v = len(x)
				continue
			}
			if p == "first" && liquid && len(x) > 0 {
				v = x[0]
				continue
			}
			if p == "last" && liquid && len(x) > 0 {
				v = x[len(x)-1]
				continue
			}
			i, e := strconv.Atoi(p)
			if e != nil || i < 0 || i >= len(x) {
				return missing{}, nil
			}
			v = x[i]
		default:
			return missing{}, nil
		}
	}
	return v, nil
}
func primitive(ctx []map[string]any, s string) (any, error) {
	s = strings.TrimSpace(s)
	if len(s) >= 2 && (s[0] == '"' || s[0] == '\'') && s[len(s)-1] == s[0] {
		inner := s[1 : len(s)-1]
		if strings.ContainsRune(inner, rune(s[0])) {
			return nil, fmt.Errorf("embedded quotes unsupported")
		}
		return inner, nil
	}
	switch s {
	case "true":
		return true, nil
	case "false":
		return false, nil
	case "nil", "null", "none":
		return nil, nil
	}
	if f, e := strconv.ParseFloat(s, 64); e == nil {
		return f, nil
	}
	return path(ctx, s)
}
func split(s string, sep rune) ([]string, error) {
	var out []string
	quote := rune(0)
	start := 0
	for i, r := range s {
		if quote != 0 {
			if r == quote {
				quote = 0
			}
			continue
		}
		if r == '\'' || r == '"' {
			quote = r
			continue
		}
		if r == sep {
			out = append(out, strings.TrimSpace(s[start:i]))
			start = i + utf8.RuneLen(r)
		}
	}
	if quote != 0 {
		return nil, fmt.Errorf("unclosed quote")
	}
	out = append(out, strings.TrimSpace(s[start:]))
	return out, nil
}
func str(x any) string {
	switch x := x.(type) {
	case nil, missing:
		return ""
	case string:
		return x
	case []any:
		p := make([]string, len(x))
		for i, v := range x {
			p[i] = str(v)
		}
		s := ","
		if liquid {
			s = ""
		}
		return strings.Join(p, s)
	case map[string]any:
		return "[object Object]"
	default:
		return fmt.Sprint(x)
	}
}
func truth(x any) bool {
	switch x := x.(type) {
	case nil, missing:
		return false
	case bool:
		return x
	case string:
		return liquid || x != ""
	case float64:
		return liquid || x != 0
	case int:
		return liquid || x != 0
	}
	return true
}
func empty(x any) bool {
	switch x := x.(type) {
	case nil, missing:
		return true
	case bool:
		return !x
	case string:
		return x == ""
	case []any:
		return len(x) == 0
	}
	return false
}
func length(x any) int {
	switch x := x.(type) {
	case []any:
		return len(x)
	case string:
		return len([]rune(x))
	case map[string]any:
		return len(x)
	}
	return 0
}
func cap(s string) string {
	r := []rune(strings.ToLower(s))
	if len(r) > 0 {
		r[0] = unicode.ToUpper(r[0])
	}
	return string(r)
}
func filter(v value, name string, args []any) (value, error) {
	s := str(v.data)
	one := func() string {
		if len(args) == 0 {
			return ""
		}
		return str(args[0])
	}
	if liquid {
		switch name {
		case "upcase", "downcase", "capitalize", "strip", "size", "escape", "default", "join", "append", "prepend", "replace":
		default:
			return v, fmt.Errorf("unsupported filter %s", name)
		}
	} else {
		switch name {
		case "upper", "lower", "capitalize", "trim", "length", "escape", "e", "safe", "default", "join", "replace":
		default:
			return v, fmt.Errorf("unsupported filter %s", name)
		}
	}
	switch name {
	case "upper", "upcase":
		return value{strings.ToUpper(s), false}, nil
	case "lower", "downcase":
		return value{strings.ToLower(s), false}, nil
	case "capitalize":
		return value{cap(s), false}, nil
	case "trim", "strip":
		return value{strings.TrimSpace(s), false}, nil
	case "size", "length":
		return value{length(v.data), false}, nil
	case "safe":
		v.safe = true
		return v, nil
	case "escape", "e":
		return value{Escape(s), true}, nil
	case "default":
		_, miss := v.data.(missing)
		if (liquid && empty(v.data)) || (!liquid && (miss || len(args) > 1 && truth(args[1]) && !truth(v.data))) {
			if len(args) > 0 {
				return value{args[0], false}, nil
			}
			return value{"", false}, nil
		}
		return v, nil
	case "append":
		return value{s + one(), false}, nil
	case "prepend":
		return value{one() + s, false}, nil
	case "join":
		x, ok := v.data.([]any)
		if !ok {
			return v, fmt.Errorf("join requires array")
		}
		p := make([]string, len(x))
		for i, a := range x {
			p[i] = str(a)
		}
		sep := one()
		if len(args) == 0 && liquid {
			sep = " "
		}
		if len(args) == 0 && !liquid {
			sep = ""
		}
		return value{strings.Join(p, sep), false}, nil
	case "replace":
		if len(args) != 2 {
			return v, fmt.Errorf("replace requires two arguments")
		}
		if one() == "" {
			return v, fmt.Errorf("empty replacement pattern unsupported")
		}
		return value{strings.ReplaceAll(s, one(), str(args[1])), false}, nil
	}
	return v, fmt.Errorf("unsupported filter")
}
func eval(ctx []map[string]any, expr string) (value, error) {
	parts, e := split(expr, '|')
	if e != nil {
		return value{}, e
	}
	v, e := primitive(ctx, parts[0])
	if e != nil {
		return value{}, e
	}
	out := value{data: v}
	for _, p := range parts[1:] {
		name, raw := p, ""
		if liquid {
			if i := strings.Index(p, ":"); i >= 0 {
				name = strings.TrimSpace(p[:i])
				raw = strings.TrimSpace(p[i+1:])
			}
		} else {
			if i := strings.Index(p, "("); i >= 0 {
				if !strings.HasSuffix(p, ")") {
					return out, fmt.Errorf("invalid filter")
				}
				name = strings.TrimSpace(p[:i])
				raw = strings.TrimSpace(p[i+1 : len(p)-1])
			}
		}
		var args []any
		if raw != "" {
			a, e := split(raw, ',')
			if e != nil {
				return out, e
			}
			for _, s := range a {
				x, e := primitive(ctx, s)
				if e != nil {
					return out, e
				}
				args = append(args, x)
			}
		}
		out, e = filter(out, name, args)
		if e != nil {
			return out, e
		}
	}
	return out, nil
}
func render(b *strings.Builder, ns []node, ctx []map[string]any, steps *int, auto bool) error {
	for _, n := range ns {
		*steps++
		if *steps > 100_000 {
			return fmt.Errorf("render step limit exceeded")
		}
		switch n.kind {
		case 't':
			b.WriteString(n.text)
		case 'v':
			v, e := eval(ctx, n.text)
			if e != nil {
				return e
			}
			s := str(v.data)
			if auto && !liquid && !v.safe {
				s = Escape(s)
			}
			b.WriteString(s)
		case 'i', 'u':
			expr := n.text
			neg := n.kind == 'u'
			if !liquid && strings.HasPrefix(expr, "not ") {
				expr = strings.TrimSpace(expr[4:])
				neg = !neg
			}
			x, e := primitive(ctx, expr)
			if e != nil {
				return e
			}
			branch := n.sub
			if truth(x) == neg {
				branch = n.alt
			}
			if e = render(b, branch, ctx, steps, auto); e != nil {
				return e
			}
		case 'f':
			x, e := primitive(ctx, n.text)
			if e != nil {
				return e
			}
			items, ok := x.([]any)
			if !ok || len(items) == 0 {
				if e = render(b, n.alt, ctx, steps, auto); e != nil {
					return e
				}
				continue
			}
			for i, item := range items {
				*steps++
				if *steps > 100_000 {
					return fmt.Errorf("render step limit exceeded")
				}
				meta := map[string]any{"index": i + 1, "index0": i, "first": i == 0, "last": i == len(items)-1, "length": len(items)}
				loopName := "loop"
				if liquid {
					loopName = "forloop"
				}
				frame := map[string]any{n.arg: item, loopName: meta}
				if e = render(b, n.sub, append(ctx, frame), steps, auto); e != nil {
					return e
				}
			}
		}
		if b.Len() > 4_000_000 {
			return fmt.Errorf("render output exceeds size limit")
		}
	}
	return nil
}
func renderTemplate(template string, data map[string]any, auto bool) (string, error) {
	if len(template) > 1_000_000 {
		return "", fmt.Errorf("template exceeds size limit")
	}
	ts, e := tokens(template)
	if e != nil {
		return "", e
	}
	i := 0
	ns, _, e := parse(ts, &i, "", 0)
	if e != nil {
		return "", e
	}
	var b strings.Builder
	steps := 0
	if e = render(&b, ns, []map[string]any{data}, &steps, auto); e != nil {
		return "", e
	}
	return b.String(), nil
}
func Render(template string, data map[string]any) (string, error) {
	return renderTemplate(template, data, true)
}
func RenderString(template string, data map[string]any, autoEscape bool) (string, error) {
	return renderTemplate(template, data, autoEscape)
}
